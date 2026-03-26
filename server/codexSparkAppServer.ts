import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { createInterface, type Interface } from 'node:readline';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

const APP_SERVER_ARGS = ['app-server'];
const APP_SERVER_MODEL = 'gpt-5.3-codex-spark';
const APP_SERVER_REASONING_EFFORT = 'low';
const APP_SERVER_SERVICE_NAME = 'codex_spark_browser';
const CLIENT_NAME = 'codex-spark-browser';
const CLIENT_VERSION = '0.1.0';
const LOCAL_CODEX_HOME_PATH = resolve(process.cwd(), '.codex-spark-home');
const RUNTIME_CWD_PATH = join(LOCAL_CODEX_HOME_PATH, 'runtime');
const STRIPPED_APP_SERVER_ENV_KEYS = [
  'CODEX_INTERNAL_ORIGINATOR_OVERRIDE',
  'CODEX_SHELL',
  'CODEX_THREAD_ID',
] as const;
const THREAD_INSTRUCTIONS = `
Generate one complete HTML document only.
Use a minimal <head> with title, color-scheme meta, and a hosted web font link.
Use Tailwind utility classes and meaningful href values.
Use Material Symbols for icons where helpful, for example <span class="material-symbols-outlined">search</span>.
This runtime cannot generate real images, so use emojis, gradients, simple SVG ONLY (no complex svgs), and strong layout/styling to create rich visuals when a design would normally rely on images.
Use emojis or other possible ways deliberately to showcase polished, friendly UI moments such as placeholders, product highlights, empty states, badges, and hero accents.
For in-page actions, call window.CodexSparkAPI.performAction(intent, payload).
Keep pages polished but reasonably compact.
No markdown fences. No extra commentary.
`;
const DISABLED_SYSTEM_SKILL_PATHS = [
  '.system/openai-docs/SKILL.md',
  '.system/skill-creator/SKILL.md',
  '.system/skill-installer/SKILL.md',
  '.system/slides/SKILL.md',
  '.system/spreadsheets/SKILL.md',
] as const;
const DISABLED_USER_SKILL_PATHS = [
  '.agents/skills/find-skills/SKILL.md',
  '.agents/skills/remotion-best-practices/SKILL.md',
] as const;

interface FormFieldState {
  name: string;
  type: string;
  value: string;
}

interface GenerationRequestBody {
  currentPageHtml?: string | null;
  formState?: FormFieldState[];
  isMobile?: boolean;
  prompt: string;
}

interface JsonRpcErrorShape {
  message?: string;
}

interface JsonRpcMessage<TResult> {
  error?: JsonRpcErrorShape;
  id?: number | string;
  method?: string;
  params?: unknown;
  result?: TResult;
}

interface PendingRequest<TResult> {
  reject(error: Error): void;
  resolve(value: TResult): void;
}

interface ActiveGeneration {
  accumulatedText: string;
  finalText?: string;
  onChunk(chunk: string): void;
  reject(error: Error): void;
  resolve(): void;
  turnCompleted?: boolean;
}

type ThreadItemShape = {
  text?: string;
  type?: string;
};

class CodexSparkAppServerClient {
  private childProcess: ChildProcessWithoutNullStreams | undefined;
  private closed = false;
  private initializePromise: Promise<void> | undefined;
  private nextRequestId = 0;
  private readonly pendingRequests = new Map<number, PendingRequest<unknown>>();
  private readonly activeGenerations = new Map<string, ActiveGeneration>();
  private prefetchedThreadId: string | undefined;
  private prefetchThreadPromise: Promise<void> | undefined;
  private runtimeCwdPath: string | undefined;
  private stdoutReader: Interface | undefined;

  async close(): Promise<void> {
    this.closed = true;
    this.rejectPending(new Error('Codex App Server client closed.'));

    const childProcess = this.childProcess;
    this.childProcess = undefined;

    this.stdoutReader?.close();
    this.stdoutReader = undefined;
    this.prefetchedThreadId = undefined;
    this.prefetchThreadPromise = undefined;

    if (!childProcess || childProcess.exitCode !== null) {
      return;
    }

    childProcess.kill();
  }

  async streamGeneration(body: GenerationRequestBody, onChunk: (chunk: string) => void): Promise<void> {
    await this.initialize();

    const threadResult = await this.checkoutThread();
    const threadId = threadResult.threadId;
    const turnId = await this.startTurn(threadId, buildUserPrompt(body));
    const generationKey = createGenerationKey(threadId, turnId);

    const completion = new Promise<void>((resolve, reject) => {
      this.activeGenerations.set(generationKey, {
        accumulatedText: '',
        onChunk,
        reject,
        resolve,
      });
    });

    try {
      await completion;
    } finally {
      this.activeGenerations.delete(generationKey);
    }
  }

  async prewarm(): Promise<void> {
    await this.initialize();
    await this.prefetchThread();
  }

  private async initialize(): Promise<void> {
    if (!this.initializePromise) {
      this.initializePromise = this.initializeOnce().catch((error) => {
        this.initializePromise = undefined;
        throw error;
      });
    }

    return this.initializePromise;
  }

  private async initializeOnce(): Promise<void> {
    const codexHome = await ensureLocalCodexHome();
    this.runtimeCwdPath = codexHome.runtimeCwd;

    const childProcess = spawn('codex', APP_SERVER_ARGS, {
      cwd: process.cwd(),
      env: createAppServerEnv(codexHome.path),
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    this.childProcess = childProcess;
    this.stdoutReader = createInterface({ input: childProcess.stdout });
    this.stdoutReader.on('line', (line) => {
      this.handleStdoutLine(line);
    });

    childProcess.on('error', (error) => {
      this.rejectPending(error);
    });

    childProcess.on('exit', (code, signal) => {
      if (this.closed) {
        return;
      }

      this.rejectPending(
        new Error(`Codex App Server exited unexpectedly (${formatExitReason(code, signal)}).`),
      );
    });

    await this.request('initialize', {
      capabilities: null,
      clientInfo: {
        name: CLIENT_NAME,
        version: CLIENT_VERSION,
      },
    });
    this.notify('initialized', {});
  }

  private async startThread(): Promise<string> {
    const response = await this.request<{
      thread: {
        id: string;
      };
    }>('thread/start', {
      approvalPolicy: 'never',
      cwd: this.runtimeCwdPath ?? process.cwd(),
      developerInstructions: THREAD_INSTRUCTIONS,
      experimentalRawEvents: false,
      model: APP_SERVER_MODEL,
      persistExtendedHistory: false,
      sandbox: 'read-only',
      serviceName: APP_SERVER_SERVICE_NAME,
    });

    return response.thread.id;
  }

  private async checkoutThread(): Promise<{ prefetched: boolean; threadId: string }> {
    if (this.prefetchedThreadId) {
      const threadId = this.prefetchedThreadId;
      this.prefetchedThreadId = undefined;
      void this.prefetchThread().catch((error) => {
        console.warn('[Codex Spark] Thread prefetch failed:', error);
      });
      return { prefetched: true, threadId };
    }

    const threadId = await this.startThread();
    void this.prefetchThread().catch((error) => {
      console.warn('[Codex Spark] Thread prefetch failed:', error);
    });
    return { prefetched: false, threadId };
  }

  private async prefetchThread(): Promise<void> {
    if (this.closed || this.prefetchedThreadId || this.prefetchThreadPromise) {
      return;
    }

    this.prefetchThreadPromise = (async () => {
      try {
        await this.initialize();
        this.prefetchedThreadId = await this.startThread();
      } finally {
        this.prefetchThreadPromise = undefined;
      }
    })();

    await this.prefetchThreadPromise;
  }

  private async startTurn(threadId: string, input: string): Promise<string> {
    const response = await this.request<{
      turn: {
        id: string;
      };
    }>('turn/start', {
      effort: APP_SERVER_REASONING_EFFORT,
      input: [
        {
          text: input,
          text_elements: [],
          type: 'text',
        },
      ],
      threadId,
    });

    return response.turn.id;
  }

  private flushRemainder(generationKey: string, finalText: string): void {
    const activeGeneration = this.activeGenerations.get(generationKey);

    if (!activeGeneration || !finalText) {
      return;
    }

    if (finalText.startsWith(activeGeneration.accumulatedText)) {
      const remainder = finalText.slice(activeGeneration.accumulatedText.length);
      if (remainder) {
        activeGeneration.accumulatedText = finalText;
        activeGeneration.onChunk(remainder);
      }
      return;
    }

    if (!activeGeneration.accumulatedText) {
      activeGeneration.accumulatedText = finalText;
      activeGeneration.onChunk(finalText);
    }
  }

  private handleStdoutLine(line: string): void {
    const payload = line.trim();

    if (!payload) {
      return;
    }

    let message: JsonRpcMessage<unknown>;

    try {
      message = JSON.parse(payload) as JsonRpcMessage<unknown>;
    } catch {
      return;
    }

    if (typeof message.id === 'number') {
      this.handleResponse(message);
      return;
    }

    if (typeof message.method === 'string') {
      this.handleNotification(message.method, message.params);
    }
  }

  private handleNotification(method: string, params: unknown): void {
    if (method === 'item/agentMessage/delta') {
      const notification = params as {
        delta?: string;
        threadId?: string;
        turnId?: string;
      };
      const generationKey = createGenerationKey(notification.threadId, notification.turnId);
      const activeGeneration = this.activeGenerations.get(generationKey);

      if (!activeGeneration || typeof notification.delta !== 'string' || notification.delta.length === 0) {
        return;
      }

      activeGeneration.accumulatedText += notification.delta;
      activeGeneration.onChunk(notification.delta);
      return;
    }

    if (method === 'item/completed') {
      const notification = params as {
        item?: ThreadItemShape;
        threadId?: string;
        turnId?: string;
      };
      const generationKey = createGenerationKey(notification.threadId, notification.turnId);

      if (notification.item?.type === 'agentMessage' && typeof notification.item.text === 'string') {
        const activeGeneration = this.activeGenerations.get(generationKey);
        if (activeGeneration) {
          activeGeneration.finalText = notification.item.text;
          if (activeGeneration.turnCompleted) {
            this.flushRemainder(generationKey, notification.item.text);
            activeGeneration.resolve();
            return;
          }
        }
        this.flushRemainder(generationKey, notification.item.text);
      }
      return;
    }

    if (method !== 'turn/completed') {
      return;
    }

    const notification = params as {
      threadId?: string;
      turn?: {
        error?: {
          message?: string;
        } | null;
        id?: string;
        status?: string;
      };
    };
    const generationKey = createGenerationKey(notification.threadId, notification.turn?.id);
    const activeGeneration = this.activeGenerations.get(generationKey);

    if (!activeGeneration) {
      return;
    }

    if (notification.turn?.status === 'failed') {
      activeGeneration.reject(
        new Error(notification.turn.error?.message?.trim() || `Turn ${notification.turn?.id ?? 'unknown'} failed.`),
      );
      return;
    }

    activeGeneration.turnCompleted = true;
    if (activeGeneration.finalText) {
      this.flushRemainder(generationKey, activeGeneration.finalText);
      activeGeneration.resolve();
      return;
    }

    if (activeGeneration.accumulatedText.length > 0) {
      activeGeneration.resolve();
    }
  }

  private handleResponse(message: JsonRpcMessage<unknown>): void {
    const pendingRequest = this.pendingRequests.get(Number(message.id));

    if (!pendingRequest) {
      return;
    }

    this.pendingRequests.delete(Number(message.id));

    if (message.error) {
      pendingRequest.reject(new Error(message.error.message?.trim() || 'Unknown JSON-RPC error.'));
      return;
    }

    pendingRequest.resolve(message.result);
  }

  private notify(method: string, params: unknown): void {
    this.writeMessage({
      jsonrpc: '2.0',
      method,
      params,
    });
  }

  private async request<TResult>(method: string, params: unknown): Promise<TResult> {
    if (!this.childProcess?.stdin) {
      throw new Error('Codex App Server process is not running.');
    }

    const id = ++this.nextRequestId;

    return new Promise<TResult>((resolve, reject) => {
      this.pendingRequests.set(id, {
        reject,
        resolve: (value) => {
          resolve(value as TResult);
        },
      });

      try {
        this.writeMessage({
          id,
          jsonrpc: '2.0',
          method,
          params,
        });
      } catch (error) {
        this.pendingRequests.delete(id);
        reject(error instanceof Error ? error : new Error('Failed to write JSON-RPC request.'));
      }
    });
  }

  private rejectPending(error: Error): void {
    for (const [id, pendingRequest] of this.pendingRequests) {
      this.pendingRequests.delete(id);
      pendingRequest.reject(error);
    }

    for (const [generationKey, activeGeneration] of this.activeGenerations) {
      this.activeGenerations.delete(generationKey);
      activeGeneration.reject(error);
    }
  }

  private writeMessage(payload: {
    id?: number;
    jsonrpc: '2.0';
    method?: string;
    params?: unknown;
  }): void {
    if (!this.childProcess?.stdin) {
      throw new Error('Codex App Server process is not running.');
    }

    this.childProcess.stdin.write(`${JSON.stringify(payload)}\n`);
  }
}

const appServerClient = new CodexSparkAppServerClient();

export function createCodexSparkPlugin(): Plugin {
  const attachMiddleware = (server: { middlewares: { use(path: string, handler: (req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) => void): void } }) => {
    server.middlewares.use('/api/generate', (req, res, next) => {
      void handleGenerateRequest(req, res, next);
    });
  };

    return {
      name: 'codex-spark-app-server',
    configurePreviewServer(server) {
      attachMiddleware(server);
      void appServerClient.prewarm().catch((error) => {
        console.warn('[Codex Spark] Preview prewarm failed:', error);
      });
    },
    configureServer(server) {
      attachMiddleware(server);
      void appServerClient.prewarm().catch((error) => {
        console.warn('[Codex Spark] Dev prewarm failed:', error);
      });
    },
  };
}

async function handleGenerateRequest(
  req: IncomingMessage,
  res: ServerResponse,
  next: (error?: unknown) => void,
): Promise<void> {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.setHeader('Allow', 'POST, OPTIONS');
    res.end('Method not allowed');
    return;
  }

  try {
    const body = await readJsonBody(req);

    if (typeof body.prompt !== 'string' || body.prompt.trim().length === 0) {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: 'A prompt is required.' }));
      return;
    }

    let responseClosed = false;
    req.on('close', () => {
      responseClosed = true;
    });

    res.statusCode = 200;
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('X-Accel-Buffering', 'no');

    await appServerClient.streamGeneration(body, (chunk) => {
      if (!responseClosed && !res.writableEnded) {
        res.write(`${JSON.stringify({ type: 'chunk', value: chunk })}\n`);
      }
    });

    if (!responseClosed && !res.writableEnded) {
      res.end(`${JSON.stringify({ type: 'done' })}\n`);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown generation error.';

    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    }

    if (!res.writableEnded) {
      res.end(`${JSON.stringify({ type: 'error', message })}\n`);
    } else {
      next(error);
    }
  }
}

async function readJsonBody(req: IncomingMessage): Promise<GenerationRequestBody> {
  let rawBody = '';

  for await (const chunk of req) {
    rawBody += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
  }

  if (!rawBody.trim()) {
    throw new Error('Request body is empty.');
  }

  return JSON.parse(rawBody) as GenerationRequestBody;
}

interface LocalCodexHome {
  configPath: string;
  modelInstructionsPath: string;
  path: string;
  runtimeCwd: string;
}

function createRuntimeInstructionsSourcePath(): string {
  return fileURLToPath(new URL('./prompts/codex-spark-runtime.md', import.meta.url));
}

async function ensureLocalCodexHome(): Promise<LocalCodexHome> {
  const resolvedPath = LOCAL_CODEX_HOME_PATH;
  const runtimeCwd = RUNTIME_CWD_PATH;
  const configPath = join(resolvedPath, 'config.toml');
  const modelInstructionsPath = join(resolvedPath, 'model_instructions.md');
  const authSourcePath = join(homedir(), '.codex', 'auth.json');
  const authTargetPath = join(resolvedPath, 'auth.json');
  const disabledSkillPaths = [
    ...DISABLED_SYSTEM_SKILL_PATHS.map((relativePath) => {
      return join(resolvedPath, 'skills', relativePath);
    }),
    ...DISABLED_USER_SKILL_PATHS.map((relativePath) => {
      return join(homedir(), relativePath);
    }),
  ];

  await mkdir(resolvedPath, { recursive: true });
  await mkdir(runtimeCwd, { recursive: true });
  await rm(join(resolvedPath, 'skills'), { force: true, recursive: true });
  await rm(join(resolvedPath, 'AGENTS.md'), { force: true });
  await rm(join(resolvedPath, 'AGENTS.override.md'), { force: true });
  await copyFile(createRuntimeInstructionsSourcePath(), modelInstructionsPath);
  await writeFile(
    configPath,
    [
      'hide_agent_reasoning = true',
      'model_reasoning_effort = "low"',
      'model_reasoning_summary = "none"',
      'model_supports_reasoning_summaries = false',
      `model_instructions_file = "${modelInstructionsPath}"`,
      'suppress_unstable_features_warning = true',
      'web_search = "disabled"',
      '',
      '[features]',
      'responses_websockets = true',
      'responses_websockets_v2 = true',
      '',
      ...disabledSkillPaths.flatMap((skillPath) => {
        return [
          '[[skills.config]]',
          `path = "${skillPath}"`,
          'enabled = false',
          '',
        ];
      }),
    ].join('\n'),
    'utf8',
  );

  try {
    await copyFile(authSourcePath, authTargetPath);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';

    if (!message.includes('ENOENT')) {
      throw error;
    }
  }

  return {
    configPath,
    modelInstructionsPath,
    path: resolvedPath,
    runtimeCwd,
  };
}

function buildUserPrompt(body: GenerationRequestBody): string {
  const isEdit = typeof body.currentPageHtml === 'string' && body.currentPageHtml.length > 0;

  let userPrompt = '';

  if (isEdit) {
    const formStateBlock = Array.isArray(body.formState) && body.formState.length > 0
      ? `\n\nThe user entered the following values into input fields on the previous page:\n${body.formState.map((field) => `- ${field.name || 'unnamed'} (${field.type}): "${field.value}"`).join('\n')}\n`
      : '';

    userPrompt = `
Update the current page.
User intent: "${body.prompt}"
Keep the overall style broadly consistent.
Return one complete HTML document.${formStateBlock}

CURRENT HTML:
${body.currentPageHtml}
`;
  } else {
    userPrompt = `
Generate one new webpage for this request: "${body.prompt}"
Return one complete HTML document.
`;
  }

  if (body.isMobile) {
    userPrompt += `\nIMPORTANT: The user is on a MOBILE device with a narrow viewport. Design mobile-first:\n- Use a single-column layout\n- Use responsive Tailwind classes\n- Avoid horizontal scrolling\n- Stack elements vertically\n- Keep navigation simple\n`;
  }

  return userPrompt;
}

function createAppServerEnv(codexHomePath: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CODEX_HOME: codexHomePath,
  };

  for (const key of STRIPPED_APP_SERVER_ENV_KEYS) {
    delete env[key];
  }

  return env;
}

function createGenerationKey(threadId?: string, turnId?: string): string {
  return `${threadId ?? ''}:${turnId ?? ''}`;
}

function formatExitReason(code: number | null, signal: NodeJS.Signals | null): string {
  if (signal) {
    return `signal ${signal}`;
  }

  if (typeof code === 'number') {
    return `code ${code}`;
  }

  return 'unknown reason';
}
