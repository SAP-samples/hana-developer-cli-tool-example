---
description: "Use when modifying the bundled VS Code extension in vscode-extension/. Covers custom editors (.hdbcalculationview, .hdbtable, .hdbview, etc.), local Express server lifecycle, connection auto-discovery, and .vsix bundling."
applyTo: "vscode-extension/**"
---

# VS Code Extension Development Guidelines (`vscode-extension/`)

`vscode-extension/` packages the **hana-cli Tools for SAP HANA** extension (`SAP-samples.hana-cli`), which is bundled as a self-contained `.vsix` inside the `hana-cli` npm package and installed via `hana-cli vscode install` (or checked via `hana-cli vscode status`).

> **Note on Related Repo**: This in-repo extension provides visual custom editors and webviews. The separate repository [`SAP-samples/hana-cli-vscode-mcp`](https://github.com/SAP-samples/hana-cli-vscode-mcp) (`../hana-cli-vscode-mcp`) is the lightweight VS Code Marketplace extension (`SAPOSS.hana-cli-mcp`) that registers the `hana-cli-mcp` STDIO server with VS Code's language model API.

## Architecture (`vscode-extension/src/`)

- **`extension.ts`** — Activation, status bar, `hana-cli.*` commands, connection auto-resolution (`hana-cli.projectPath` setting -> subfolder scan via `discoverConfigDirs()` -> QuickPick when multiple CAP/HANA configs exist).
- **`server/lifecycle.ts`** — Starts and stops the embedded local Express server (`routes/`) on an ephemeral port and injects resolved HANA credentials. Automatically schedules shutdown when all webviews close.
- **`connection/`** — `discovery.ts` (bounded workspace scan for `.cdsrc-private.json`, `default-env.json`, CAP `package.json`), `resolver.ts`, `manager.ts` (VS Code `SecretStorage`), `statusBar.ts`.
- **`editors/`**:
  - `calcViewEditor.ts` — Custom editor (`hana-cli.calcViewEditor`) for `*.hdbcalculationview`.
  - `artifactInspector.ts` — Custom inspectors for `*.hdbtable`, `*.hdbmigrationtable`, `*.hdbview`, `*.hdbprocedure`, `*.hdbfunction`, `*.hdbsynonym`, `*.hdbrole`, `*.hdbsequence` (extracts runtime object name via `runtimeName.ts` and pre-fills the webview).
  - `toolsPanel.ts` — Command palette webview panels (`hana-cli.openTools`, `hana-cli.openQuery`, `hana-cli.showTables`, etc.).
- **`webview/`** — HTML/CSP bootstrap loading the built Vue SPA from `vscode-extension/webview-dist/` and injecting the local server port and initial route/object state.

## Build & Packaging Pipeline

When changing either `app/vue/` (affecting webviews) or `vscode-extension/src/`:

```bash
# Bundle webview (from app/vue) + compile TypeScript 7 + copy _i18n + bundle with esbuild
npm run build:vscode

# Package into vscode-extension/hana-cli-<version>.vsix (also run automatically on npm prepack)
npm run package:vscode
```

## Key Rules

1. **No Native Addons in Bundle**: The packaged `.vsix` must remain OS-portable (`node:sqlite` built-in is used on Node 22+, no platform-specific native binaries).
2. **Subfolder Connection Discovery**: Do not assume `.cdsrc-private.json` or `default-env.json` is at `workspaceFolders[0]` root; use `discoverConfigDirs()` and respect `hana-cli.projectPath`.
3. **Webview Communication**: Pass the ephemeral local Express server URL to the Vue webview so `vscodeAdapter.ts` (`getApiBaseUrl()`) routes all REST/WebSocket requests to `http://127.0.0.1:<port>`.
