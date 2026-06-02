# Security Policy

## Supported Versions

This project is an early-stage prototype. Security fixes are handled on the `main` branch.

## Reporting a Vulnerability

Please do not open a public issue for a suspected vulnerability.

Report security concerns through GitHub's private vulnerability reporting if it is available for this repository, or contact the maintainer through the GitHub profile for `mahesh0431`.

Please include:

- A short description of the issue.
- Steps to reproduce.
- Impact and affected files or flows.
- Any suggested mitigation.

## Local Data and Secrets

The app starts a local Codex App Server process and may copy local Codex auth into a repo-local runtime folder. Runtime folders are ignored by git and should never be committed.

Do not enter secrets, passwords, API keys, personal data, or proprietary code into generated pages unless you are comfortable sending that content through your configured Codex account.
