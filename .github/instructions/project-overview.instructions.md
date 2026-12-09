---
description: "Comprehensive overview of the SAP HANA Developer CLI Tool project. Provides foundational context on project architecture, runtime stack, operating surfaces, related repositories, and core development invariants."
---

# SAP HANA Developer CLI Tool — Project Overview

For quick operational reference, see the root **[AGENTS.md](../../AGENTS.md)**.

## Project Purpose

**hana-cli** is a developer-centric command-line and visual toolset for SAP HANA database development (local HANA, HANA Cloud, SAP BTP, and CAP/CDS hybrid workflows). It wraps complex multi-step catalog queries, data operations, and diagnostics into **185+ commands** across 16 categories.

## Five Operating Surfaces

```text
┌────────────────────────────────────────────────────────────────────────────┐
│                         SAP HANA Developer CLI (v4.x)                      │
├────────────────────────────────────────────────────────────────────────────┤
│  1. CLI Mode        2. Interactive   3. Web UI & API   4. VS Code Ext      │
│  (bin/*.js, yargs)  (REPL/menus)     (Express+Vue 3)   (vscode-extension/) │
│                                                                            │
│  5. MCP Server (mcp-server/src/ — Tier-1 + hana_execute + dynamic tools)   │
├──────────────────────────────────────┬─────────────────────────────────────┤
│             Command Layer (`bin/*`, `bin/commandMetadata.js`)              │
├──────────────────────┬───────────────┴──────────────┬──────────────────────┤
│   Core Utilities     │  DB Abstraction (`database/`)│   Express 5 Routes   │
│ (`base-lite.js`,     │  - `hanaDirect.js` (hdb)     │   (`routes/*.js` +   │
│  `base.js`, `i18n`,  │  - `hanaCDS.js` (@cap-js)    │    WebSocket `/ws`)  │
│  `connections.js`)   │  - `postgres.js` / `sqlite`  │                      │
└──────────────────────┴──────────────────────────────┴──────────────────────┘
```

## Related Ecosystem Repositories

| Repository | Local Sibling Path | Role |
|---|---|---|
| [`SAP-samples/hana-developer-cli-tool-example`](https://github.com/SAP-samples/hana-developer-cli-tool-example) | `.` | Main repository: CLI (`bin/`), Express API (`routes/`), Vue 3 SPA (`app/vue/`), VS Code artifact editors (`vscode-extension/`), MCP server (`mcp-server/`), portable instructions (`agent-instructions/`), and Claude plugin mirror (`plugin/`). |
| [`SAP-samples/hana-cli-claude-plugin`](https://github.com/SAP-samples/hana-cli-claude-plugin) | `../hana-cli-claude-plugin` | Standalone Claude Code plugin repository (`.claude-plugin/plugin.json` + `.mcp.json`). Mirrors `plugin/`. |
| [`SAP-samples/hana-cli-vscode-mcp`](https://github.com/SAP-samples/hana-cli-vscode-mcp) | `../hana-cli-vscode-mcp` | VS Code Marketplace MCP Server extension (`SAPOSS.hana-cli-mcp`) registering `hana-cli-mcp` via `vscode.lm.registerMcpServerDefinitionProvider`. |

## Technology Stack

- **Runtime**: Node.js `>=22.0.0` (Node.js 24 LTS recommended), pure ESM (`"type": "module"`).
- **CAP & Database Drivers**: `@sap/cds` `^10.x`, `@cap-js/hana` `^3.x`, `@cap-js/postgres` `^3.x`, `@cap-js/sqlite` `^3.x` (uses built-in `node:sqlite`), native `hdb` + `sap-hdb-promisfied`.
- **CLI & Terminal**: `yargs` 18, `@inquirer/prompts` 8, `inquirer` 14, `terminal-kit` 3, `ora` 9, `chalk` 5.
- **Web UI (`app/vue/`)**: Vue 3.5, `@ui5/webcomponents` 2.7 (`sap_horizon` theme), Vite 8, `vue-router` 5, `@vue-flow/core` (Calculation View editor), `echarts` 6, Monaco editor, Vitest 4.
- **VS Code Extension (`vscode-extension/`)**: TypeScript 7, `esbuild`, `@vscode/vsce`, custom editors for `.hdbcalculationview`, `.hdbtable`, `.hdbview`, `.hdbprocedure`, `.hdbfunction`, `.hdbsynonym`, `.hdbrole`, `.hdbsequence`.
- **MCP Server (`mcp-server/`)**: `@modelcontextprotocol/sdk` `^1.29.x`, TypeScript 7, JSON-RPC over STDIO, tiered tool discovery (`TIER_1_COMMANDS` + `hana_execute` router + `hana_discover_by_category`).
- **Internationalization (`_i18n/`)**: `@sap/textbundle` 6 across **10 languages**: English base (`*.properties`) + `de`, `es`, `fr`, `hi`, `ja`, `ko`, `pl`, `pt`, `zh`.
- **Testing & Quality**: Mocha 11 (`tests/.mocharc.json`, 16 parallel jobs), Chai 6, Sinon 22, `esmock` 2.7, `supertest` 7, `c8` 11 (`.c8rc.json`, 80% coverage threshold), ESLint 10 flat config (`eslint.config.js` with `@sap/eslint-plugin-cds`).

## Key Architectural Patterns

1. **Two-Phase Lazy Loading (`base-lite.js` vs `base.js`)**:
   - `bin/cli.js` and top-level exports in `bin/*.js` import only `utils/base-lite.js` (and `utils/doc-linker.js`) to keep `--version` and `--help` startup under ~150ms.
   - `utils/base.js` (heavy DB drivers, terminal-kit, prompts) is loaded via dynamic `await import('../utils/base.js')` inside `handler(argv)`.
2. **Database Client Factory (`utils/database/index.js`)**:
   - `dbClientClass.getNewClient(prompts)` returns a unified client (`hanaDirect.js`, `hanaCDS.js`, `postgres.js`, or `sqlite.js`).
3. **6-Step Connection Resolution (`utils/connections.js`)**:
   - Checks in order: `default-env-admin.json` (with `--admin`), `.cdsrc-private.json`, `.env` / `VCAP_SERVICES`, `--conn` parameter, `default-env.json` (walking parent dirs), `~/.hana-cli/default.json`.
4. **Dual-Target Vue UI (`app/vue/src/adapters/`)**:
   - `browserAdapter.ts` serves Express browser sessions (`hana-cli ui`); `vscodeAdapter.ts` connects VS Code webviews to the extension's ephemeral local Express server.
5. **Tiered MCP Server (`mcp-server/src/tools/`)**:
   - Exposes ~22 initial tools (Tier-1 commands + `hana_execute` router + discovery/content tools) and dynamically promotes category tools via `hana_discover_by_category` (or registers all 185+ tools with `--full`).

## Critical Development Rules

1. **Pure ESM**: Always use `import`/`export` with `.js` extensions; never use `require()` or `module.exports`.
2. **No Credentials in Repo**: Never write or commit real HANA credentials to `default-env*.json`.
3. **SQL Injection Guards**: Always use prepared statements (`preparePromisified` / `statementExecPromisified`) and validate identifiers with `base.sqlInjection.isAcceptableParameter()`.
4. **Connection Cleanup**: Every `await base.createDBConnection()` must pair with `base.end()` on success and `base.error(error)` in `catch`.
5. **i18n Everywhere**: Use `bundle.getText()` for all user-facing strings; run `npm run validate:i18n:quiet` after changes.
6. **MCP STDIO Discipline**: Never use `console.log()` in `mcp-server/src/**` — use `console.error()` only.
7. **Scoped Testing**: Run targeted Mocha tests (`npx mocha --config=tests/.mocharc.json tests/<name>.Test.js`) or `npm run test:output` / `npm run test:json` rather than dumping full suite logs to terminal output.

## Specialized Instruction Guides (`.github/instructions/`)

- `cli-command-development.instructions.md` — CLI commands (`bin/*.js`)
- `route-development.instructions.md` — Express 5 routes (`routes/*.js`)
- `vue-ui-development.instructions.md` — Vue 3 + UI5 Web Components SPA (`app/vue/`)
- `vscode-extension.instructions.md` — Bundled VS Code extension (`vscode-extension/`)
- `mcp-server-development.instructions.md` — TypeScript MCP server (`mcp-server/src/`)
- `testing.instructions.md` & `e2e-test-creation.instructions.md` — Unit, route, CLI, and E2E tests (`tests/`)
- `i18n-translation-management.instructions.md` — i18n bundles (`_i18n/`)
- `release-management.instructions.md` — Versioning & release workflow (`scripts/prepare-release.js`)
