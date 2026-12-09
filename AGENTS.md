# AGENTS.md

Guidance for OpenCode, Claude Code, GitHub Copilot, Cursor, and other AI coding agents working in `hana-developer-cli-tool-example`.

## Project Overview

**hana-cli** (`v4.x`) is a developer-centric tool for SAP HANA database development with **185+ commands** across 16 categories.
- **Runtime**: Node.js `>=22.0.0` (Node.js 24 LTS recommended), pure ESM (`"type": "module"`).
- **Target Stack**: SAP CAP 10 (`@sap/cds` ^10.x, `@cap-js/hana` ^3.x, `@cap-js/postgres` ^3.x, `@cap-js/sqlite` ^3.x), TypeScript 7 (`mcp-server/`, `vscode-extension/`), Vue 3.5 + `@ui5/webcomponents` 2.7 (`app/vue/`).
- **Five Operating Surfaces**:
  1. **CLI** (`bin/cli.js`, `bin/*.js`) — Direct command execution with lazy loading (~150ms startup).
  2. **Interactive Mode** (`hana-cli interactive`) — Menu-driven REPL with command discovery and presets.
  3. **Web UI & REST API Server** (`routes/*.js` + `app/vue/`) — Express 5 server + Vue 3 SPA (`hana-cli ui`, `hana-cli tablesUI`, etc.).
  4. **VS Code Extension** (`vscode-extension/`) — Bundled `.vsix` (`hana-cli vscode install`) providing custom editors (`.hdbcalculationview`, `.hdbtable`, `.hdbview`, `.hdbprocedure`, `.hdbfunction`, `.hdbsynonym`, `.hdbrole`, `.hdbsequence`) backed by `app/vue/` webviews.
  5. **MCP Server** (`mcp-server/src/`) — TypeScript JSON-RPC over STDIO server with a **tiered tool architecture** (~22 initial tools: Tier-1 commands + `hana_execute` router + discovery/content tools; on-demand category activation via `hana_discover_by_category`, or `--full` for all 185+ tools).

## Related Ecosystem Repositories

When changing MCP server behavior, packaging, plugin manifests, or VS Code MCP registration, keep these sibling repositories in mind:

| Repository | Local Sibling Path | Purpose & Sync Points |
|---|---|---|
| [`SAP-samples/hana-developer-cli-tool-example`](https://github.com/SAP-samples/hana-developer-cli-tool-example) | `.` (this repo) | Core CLI (`bin/`), REST routes (`routes/`), Vue UI (`app/vue/`), VS Code artifact extension (`vscode-extension/`), MCP server (`mcp-server/`), portable instructions (`agent-instructions/`), and in-repo Claude plugin mirror (`plugin/`). |
| [`SAP-samples/hana-cli-claude-plugin`](https://github.com/SAP-samples/hana-cli-claude-plugin) | `../hana-cli-claude-plugin` | Standalone Claude Code plugin repository (`.claude-plugin/plugin.json` + `.mcp.json`) that launches `npx -y -p hana-cli hana-cli-mcp`. Mirrors `plugin/` in this repo. |
| [`SAP-samples/hana-cli-vscode-mcp`](https://github.com/SAP-samples/hana-cli-vscode-mcp) | `../hana-cli-vscode-mcp` | VS Code Marketplace MCP extension (`SAPOSS.hana-cli-mcp`) registering `hana-cli-mcp` via `vscode.lm.registerMcpServerDefinitionProvider`. |

## Commands (Prefer Scoped & Token-Efficient Execution)

**Do NOT run the full 180+ test suite unless explicitly requested.** Run targeted tests or use the file/JSON output runners to keep terminal output compact.

```bash
# Install (reproducible)
npm ci

# Targeted testing (preferred for agents)
npx mocha --config=tests/.mocharc.json tests/<command>.Test.js
npx mocha --config=tests/.mocharc.json tests/utils/<util>.Test.js
npx mocha --config=tests/.mocharc.json tests/routes/<route>.Test.js
npm run test:grep -- "<pattern>"

# Token-efficient full/suite runs (writes to file instead of flooding context)
npm run test:output         # Writes full output to test-output.txt and prints exit code
npm run test:json           # Writes structured JSON to test-results.json (query with jq)

# Category test suites
npm run test:cli            # CLI command tests only
npm run test:utils          # Utility tests only
npm run test:routes         # Express route tests only
npm run test:e2e            # E2E tests (tests/e2e/**/*.e2e.Test.js)
npm run coverage            # c8 coverage (--no-parallel)
npm run coverage:check      # Check 80% lines/functions/branches threshold

# Subproject builds & tests
npm run lint                # ESLint 10 flat config (eslint.config.js)
npm run lint:fix            # ESLint auto-fix
npm run validate:i18n:quiet # Validate i18n bundles across all 10 locales (silent on pass)
npm run types               # Generate TypeScript declarations into types/
npm run build --prefix mcp-server   # Compile MCP server TypeScript (mcp-server/src -> build/)
npm run build:vue           # Type-check & build Vue 3 SPA (app/vue/)
npm test --prefix app/vue   # Run Vue UI unit tests (Vitest)
npm run build:vscode        # Bundle VS Code extension (webview + extension + i18n)
npm run package:vscode      # Package vscode-extension/*.vsix

# Documentation & Agent Instructions
npm run build:docs-index            # Build mcp-server/docs-index.json
npm run generate:agent-instructions # Regenerate agent-instructions/ (build mcp-server first)
npm --prefix docs run docs:build    # Build VitePress docs (run npm install in docs/ first)

# Release preparation
npm run release:prepare -- --help   # Bumps versions across root, mcp-server, server.json, CHANGELOG
```

## Architecture & Directory Map

- **`bin/`** — 185+ yargs CLI command modules, `cli.js` (lazy-loading entry point), `commandMap.js` (dynamic command registry), `commandMetadata.js` (category & related-command graph).
- **`utils/`** — `base-lite.js` (fast startup: i18n proxy, colors, `getBuilder`), `base.js` (lazy-loaded DB execution, prompts, formatting), `connections.js` (6-step credential resolution), `database/` (`index.js` factory selecting `hanaDirect.js`, `hanaCDS.js`, `postgres.js`, `sqlite.js`), `dbInspect.js`, `sqlInjection.js`.
- **`routes/`** — Express 5 REST API and WebSocket routes serving `hana-cli ui` and the VS Code extension local server.
- **`app/vue/`** — Vue 3.5 + TypeScript + Vite 8 + `@ui5/webcomponents` 2.7 web UI (36 views, Monaco SQL editor, Vue Flow Calculation View editor, ECharts). Dual-targeted for browser Express mode (`vite.config.ts`) and VS Code webviews (`vite.config.vscode.ts`).
- **`vscode-extension/`** — VS Code extension (`SAP-samples.hana-cli`) providing custom HANA artifact editors and command palette integration, bundled with `esbuild`.
- **`mcp-server/src/`** — TypeScript MCP server (`index.ts`, `executor.ts`, `command-parser.ts`, `command-metadata.ts`, `tools/tier-config.ts`, `tools/router-tool.ts`, `tools/cli-tools.ts`, `tools/discovery-tools.ts`, `tools/content-tools.ts`).
- **`_i18n/`** — `@sap/textbundle` `.properties` files in 10 languages: English default (`*.properties`) + `de`, `es`, `fr`, `hi`, `ja`, `ko`, `pl`, `pt`, `zh`.
- **`agent-instructions/`** — Published as `hana-cli-agent-instructions`; generated by `scripts/generate-agent-instructions.js` for OpenCode, Claude, Copilot, Cursor, Windsurf, Cline, and `llms.txt`.
- **`tests/`** — Mocha + Chai + Sinon + `esmock` + `supertest` test suite (`helper.js`, `base.js`, `appFactory.js`).
- **`docs/`** — Separate VitePress project (`docs/package.json`).

## Hard Invariants & Guardrails

1. **Credentials Security (`default-env*.json`)**:
   - `default-env.json` in the repo root is tracked for test defaults — **NEVER write or commit real HANA credentials, hostnames, or secrets** to `default-env.json`, `default-env-admin.json`, `.cdsrc-private.json`, or `.env`. Use `hana-cli connect` locally.
2. **Pure ESM + Lazy Loading**:
   - Always use ESM `import`/`export` with explicit `.js` extensions (`import * as baseLite from '../utils/base-lite.js'`). Never use `require()` or `module.exports`.
   - In `bin/*.js`, import **only** `base-lite.js` (and `doc-linker.js`) at module top-level so CLI startup stays ~150ms. Load `../utils/base.js` dynamically inside `handler(argv)` and action functions (`const base = await import('../utils/base.js')`).
3. **SQL Injection Prevention**:
   - Always use prepared statements (`db.preparePromisified()` + `db.statementExecPromisified()`).
   - Before interpolating any identifier (schema, table, column, limit) into SQL, validate with `base.sqlInjection.isAcceptableParameter(value)`.
4. **Connection Lifecycle**:
   - Every command that opens a connection via `await base.createDBConnection()` MUST call `base.end()` on completion and `base.error(error)` in the `catch` block.
5. **Internationalization (i18n)**:
   - Never hardcode user-facing strings in `bin/` or `utils/`. Always use `baseLite.bundle.getText('key', [args])` or `base.bundle.getText('key', [args])`.
   - When adding a new feature bundle `_i18n/<feature>.properties`, register it in `utils/base-lite.js` (`additionalBundles`) and validate with `npm run validate:i18n:quiet`.
6. **MCP Server STDIO Discipline**:
   - In `mcp-server/src/**`, **NEVER call `console.log()`** — stdout is reserved exclusively for JSON-RPC messages. Log diagnostics with `console.error()` only.
   - Tool names must match `^[a-z0-9_-]+$`.
7. **ESM Mocking in Tests**:
   - Standard `sinon.stub()` cannot intercept ESM module imports. Always use `esmock` to mock module dependencies in unit tests.

## Database Inspection with `hana-cli`

When inspecting a live database or testing queries in this workspace:
- Prefer the `hana-cli` MCP tools (e.g., `hana_status`, `hana_tables`, `hana_inspectTable`, `hana_querySimple`, or `hana_execute`) when connected, or run `node bin/cli.js <command>` via shell.
- Always pass SQL via `--query`: `hana-cli querySimple --query "SELECT TOP 10 * FROM DUMMY" --output json --quiet` (never positional SQL arguments).

## Task-Specific Reference Guides

Consult `.github/instructions/` only when working in the matching area:
- **Adding/Editing CLI Commands**: `.github/instructions/cli-command-development.instructions.md` (or load skill `new-command`)
- **Express API Routes**: `.github/instructions/route-development.instructions.md`
- **Vue 3 Web UI (`app/vue/`)**: `.github/instructions/vue-ui-development.instructions.md`
- **VS Code Extension (`vscode-extension/`)**: `.github/instructions/vscode-extension.instructions.md`
- **MCP Server (`mcp-server/src/`)**: `.github/instructions/mcp-server-development.instructions.md`
- **Tests (`tests/`)**: `.github/instructions/testing.instructions.md` & `.github/instructions/e2e-test-creation.instructions.md`
- **i18n Bundles (`_i18n/`)**: `.github/instructions/i18n-translation-management.instructions.md`
- **Releases & Versioning**: `.github/instructions/release-management.instructions.md` (or load skill `release`)
