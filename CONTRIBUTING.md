# Contributing

Thanks for helping improve Codex Live Browser.

This is an early-stage generative browser powered by Codex App Server. Small, focused changes are preferred.

## Good Contributions

- Fix setup or documentation gaps.
- Improve local error handling.
- Add examples that demonstrate useful App Server and GenUI workflows.
- Improve accessibility and keyboard behavior.
- Add small tests or smoke checks around request handling.

## Local Setup

```bash
npm install
npm run dev
```

Before opening a pull request, run:

```bash
npm run typecheck
npm run build
```

## Pull Requests

- Keep pull requests focused on one change.
- Explain the behavior change and how you tested it.
- Do not commit local runtime folders, generated files, credentials, or Codex auth data.
- If a change affects prompts or generated HTML handling, include before and after notes.

## Project Boundaries

This app is intentionally local-first. Contributions should preserve that model unless there is a clear maintainer discussion first.
