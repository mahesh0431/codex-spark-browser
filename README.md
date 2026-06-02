# Codex Spark Browser

A local browser-style playground that uses `codex app-server` and `gpt-5.3-codex-spark` to stream complete HTML pages from prompts, links, and in-page actions.

This project is a public, early-stage open-source experiment for developers who want to explore local Codex-powered app interfaces. It is based on the interaction idea from [Flash Lite Browser](https://aistudio.google.com/apps/bundled/flash_lite_browser?utm_source=x&utm_medium=social&utm_campaign=&utm_content=) by [Ben Cobley](https://x.com/cobley_ben), adapted for Codex App Server and Codex Spark.

## Demo

![Codex Spark Browser demo](docs/images/demo-codex-spark-browser.png)

Demo source: [public X post](https://x.com/mahesh_palavali/status/2037106315160674743).

## Status

This repository is an active prototype, not a polished browser replacement. The goal is to make the local Codex App Server integration easier to inspect, run, and extend.

Current focus:

- Prompt-to-page generation through a local Codex App Server bridge.
- Browser-like tabs, page history, link clicks, and action handling.
- Streaming generated HTML into a sandboxed preview.
- Clear local-first behavior with no hosted backend.

## How It Works

1. The Vite dev server starts a local plugin from `server/codexSparkAppServer.ts`.
2. The plugin launches `codex app-server` with a local `CODEX_HOME` under `.codex-spark-home`.
3. The React app sends prompts, current page HTML, and form state to the local bridge.
4. Codex Spark streams back a complete HTML document for the sandboxed browser view.

The app relies on your locally authenticated Codex CLI. It does not ship a cloud backend.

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

- `.codex-spark-home/`
- `node_modules/`
- `dist/`

## Roadmap

- Improve error messages when the Codex CLI is missing or unauthenticated.
- Add more visible examples of generated page flows.
- Tighten sandbox behavior for generated HTML.
- Document extension points for alternative prompts and service names.
- Add automated smoke tests for generation request handling.

## Contributing

Issues and pull requests are welcome. Good first contributions include documentation fixes, setup improvements, UI bugs, and small examples that make local Codex App Server workflows easier to understand.

See [CONTRIBUTING.md](CONTRIBUTING.md) for the contribution workflow.

## Security and Privacy

This app runs locally and talks to your locally authenticated Codex CLI. Prompts and generated page content may be sent through Codex App Server as part of the generation workflow. The generated HTML preview is a local experiment and should not be treated as a hardened browser security boundary.

Do not paste secrets, passwords, API keys, personal data, or proprietary code into the app unless you are comfortable sending that content through your configured Codex account.

Security issues should be reported privately. See [SECURITY.md](SECURITY.md).

## License

MIT. See [LICENSE](LICENSE).
