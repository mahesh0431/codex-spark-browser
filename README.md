# Codex Live Browser

A generative browser powered by **Codex App Server**.

Instead of opening a prebuilt website, describe what you want to explore and Codex creates the interface live. It can be a travel guide, research workspace, dashboard, learning tool, catalog, planner, or something entirely new.

The result behaves like a browser experience: open tabs, follow links, go back and forward, submit forms, and interact with generated controls. Every interaction can generate the next page or update the current one, so the experience evolves as you browse.

The interaction model was inspired by [Flash Lite Browser](https://aistudio.google.com/apps/bundled/flash_lite_browser?utm_source=x&utm_medium=social&utm_campaign=&utm_content=) by [Ben Cobley](https://x.com/cobley_ben), rebuilt with Codex App Server as the local generative runtime.

## Demo

![Codex Live Browser demo](docs/images/demo-codex-spark-browser.png)

Demo source: [public X post](https://x.com/mahesh_palavali/status/2037106315160674743).

## Status

Codex Live Browser is an active prototype of a different kind of browser: its pages are generated for the user's intent instead of retrieved from a fixed website.

Current focus:

- Generate complete, interactive pages from natural-language intent.
- Stream each page into view while it is being created.
- Turn links, forms, and in-page actions into continued browsing.
- Preserve tabs, navigation history, refresh, and page state.
- Run locally through the user's authenticated Codex CLI with no hosted app backend.

## The GenUI Loop

```text
Prompt or action
      ↓
React client → local Vite bridge → Codex App Server
      ↑                                  ↓
Sandboxed live UI ← streamed HTML ← Codex turn events
```

1. The Vite plugin launches `codex app-server` over its default stdio transport.
2. The local client performs the App Server `initialize` / `initialized` handshake.
3. Each generation starts a Codex thread and turn with the user's prompt.
4. Agent-message deltas are streamed to the React client as they arrive.
5. The partial HTML is rendered continuously inside the sandboxed browser view.
6. A link click, form submission, or `window.CodexLiveAPI.performAction(...)` call sends the current UI and interaction back as a new generation request.

The implementation is intentionally direct: [`server/codexLiveAppServer.ts`](server/codexLiveAppServer.ts) contains the JSON-RPC client and Vite middleware, while [`services/codexLiveService.ts`](services/codexLiveService.ts) exposes the streamed response to the React app.

## Runtime

Codex App Server is the browser's generative engine. The browser uses:

- `initialize` and `initialized` establish the client connection.
- `thread/start` creates an isolated generation session.
- `turn/start` sends the GenUI request.
- Streamed item and turn notifications deliver the generated interface.

The app currently selects `gpt-5.3-codex-spark` for low-latency page generation.

## Things to Try

- “An interactive explainer for how transformer attention works”
- “A trip planner for five days in Kyoto with day-by-day navigation”
- “A home energy dashboard with appliance-level controls”
- “A visual SQL learning playground with progressive exercises”
- “A product comparison workspace for mechanical keyboards”

Pages are generated rather than fetched from existing websites. Unless the runtime is extended with search or other grounded data tools, factual and time-sensitive content should not be treated as verified live web data.

## Requirements

- Node.js 20+
- npm
- Codex CLI installed and authenticated

```bash
codex login
codex app-server --help
```

## Run Locally

```bash
npm install
npm run dev
```

Open:

```text
http://127.0.0.1:3000
```

## Development

Useful commands:

```bash
npm run typecheck
npm run build
```

Runtime files are intentionally ignored by git:

- `.codex-live-browser-home/`
- `node_modules/`
- `dist/`

## Project Map

| Area | Purpose |
|---|---|
| `server/codexLiveAppServer.ts` | Launches App Server, manages JSON-RPC threads and turns, and streams output |
| `server/prompts/codex-live-runtime.md` | Constrains Codex to produce one complete HTML document |
| `services/codexLiveService.ts` | Reads the local streaming endpoint in the React client |
| `components/Sandbox.tsx` | Renders generated HTML and converts UI events into browser actions |
| `App.tsx` | Manages tabs, history, navigation, and generation state |

## Roadmap

- Improve App Server authentication and startup diagnostics.
- Support resumable App Server threads instead of one generation thread per request.
- Add optional search and data tools for grounded live information.
- Tighten sandbox behavior for generated HTML.
- Add automated protocol and generation smoke tests.
- Document model, prompt, and tool extension points.

## Contributing

Issues and pull requests are welcome. Good first contributions include documentation fixes, setup improvements, browser UI bugs, and new ways to make generated browsing more useful.

See [CONTRIBUTING.md](CONTRIBUTING.md) for the contribution workflow.

## Security and Privacy

This app runs locally and talks to your locally authenticated Codex CLI. Prompts and generated page content may be sent through Codex App Server as part of the generation workflow. The generated HTML preview is a local experiment and should not be treated as a hardened browser security boundary.

Do not paste secrets, passwords, API keys, personal data, or proprietary code into the app unless you are comfortable sending that content through your configured Codex account.

Security issues should be reported privately. See [SECURITY.md](SECURITY.md).

## License

MIT. See [LICENSE](LICENSE).
