import type { FormFieldState } from '../types';

interface StreamEvent {
  message?: string;
  type: 'chunk' | 'done' | 'error';
  value?: string;
}

export async function* streamPageGeneration(
  prompt: string,
  currentPageHtml: string | null = null,
  abortSignal?: AbortSignal,
  formState?: FormFieldState[],
  isMobile: boolean = false,
): AsyncGenerator<string> {
  yield `__TOKEN__${JSON.stringify({ input: 0, output: 0, isEstimate: true })}`;

  try {
    const response = await fetch('/api/generate', {
      body: JSON.stringify({
        currentPageHtml,
        formState,
        isMobile,
        prompt,
      }),
      headers: {
        'Content-Type': 'application/json',
      },
      method: 'POST',
      signal: abortSignal,
    });

    if (!response.ok || !response.body) {
      const errorText = await response.text().catch(() => '');
      throw new Error(errorText || `Codex Live generation request failed with status ${response.status}.`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let totalChars = 0;

    while (true) {
      const { done, value } = await reader.read();

      if (done) {
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const chunk = parseStreamEvent(line);

        if (!chunk) {
          continue;
        }

        if (chunk.type === 'error') {
          throw new Error(chunk.message || 'Codex Live generation failed.');
        }

        if (chunk.type === 'chunk' && typeof chunk.value === 'string') {
          totalChars += chunk.value.length;
          yield `__TOKEN__${JSON.stringify({ input: 0, output: Math.round(totalChars / 4), isEstimate: true })}`;
          yield chunk.value;
        }
      }
    }

    const finalChunk = parseStreamEvent(buffer);

    if (finalChunk?.type === 'error') {
      throw new Error(finalChunk.message || 'Codex Live generation failed.');
    }

    if (finalChunk?.type === 'chunk' && typeof finalChunk.value === 'string') {
      totalChars += finalChunk.value.length;
      yield `__TOKEN__${JSON.stringify({ input: 0, output: Math.round(totalChars / 4), isEstimate: true })}`;
      yield finalChunk.value;
    }

    yield `__META__${JSON.stringify({
      tokenCount: { input: 0, output: Math.round(totalChars / 4) },
    })}`;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }

    const message = error instanceof Error ? error.message : 'Unknown Codex Live generation error.';
    console.error('Codex Live stream error:', error);
    yield `<div class="p-8 text-red-600"><h1>Generation Error</h1><p>${escapeHtml(message)}</p></div>`;
  }
}

function parseStreamEvent(line: string): StreamEvent | null {
  const trimmed = line.trim();

  if (!trimmed) {
    return null;
  }

  return JSON.parse(trimmed) as StreamEvent;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
