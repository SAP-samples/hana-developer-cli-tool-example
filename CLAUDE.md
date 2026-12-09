# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) and compatible agents when working in this repository. See **[AGENTS.md](./AGENTS.md)** for the full canonical instructions.

## Project Overview

**hana-cli** (`v4.x`) is a developer-centric CLI tool for SAP HANA database development with **185+ commands** across 16 categories.
- **Runtime**: Node.js `>=22.0.0` (Node.js 24 LTS recommended), pure ESM (`"type": "module"`).
- **Stack**: SAP CAP 10 (`@sap/cds` ^10.x, `@cap-js/hana` ^3.x, `@cap-js/postgres` ^3.x, `@cap-js/sqlite` ^3.x), TypeScript 7 (`mcp-server/`, `vscode-extension/`), Vue 3.5 + `@ui5/webcomponents` 2.7 (`app/vue/`).
- **Operating Surfaces**:
  1. **CLI** (`bin/cli.js`, `bin/*.js`) — Lazy-loaded yargs commands (~150ms startup).
  2. **Interactive Menu** (`hana-cli interactive`) — Menu-driven REPL with presets.
  3. **Web UI & REST API** (`routes/` + `app/vue/`) — Express 5 server + Vue 3 SPA (`hana-cli ui`).
  4. **VS Code Extension** (`vscode-extension/`) — Bundled `.vsix` (`hana-cli vscode install`) with custom editors for `.hdbcalculationview`, `.hdbtable`, `.hdbview`, `.hdbprocedure`, `.hdbfunction`, `.hdbsynonym`, `.hdbrole`, `.hdbsequence`.
  5. **MCP Server** (`mcp-server/src/`) — TypeScript JSON-RPC STDIO server using a **tiered tool architecture** (Tier-1 tools + `hana_execute` router + `hana_discover_by_category` dynamic category promotion, or `--full` for all 185+ tools).

## Related Ecosystem Repositories

- **[`SAP-samples/hana-cli-claude-plugin`](https://github.com/SAP-samples/hana-cli-claude-plugin)** (`../hana-cli-claude-plugin`) — Standalone Claude Code plugin repository wrapping `hana-cli-mcp` (mirrors `plugin/` in this repo).
- **[`SAP-samples/hana-cli-vscode-mcp`](https://github.com/SAP-samples/hana-cli-vscode-mcp)** (`../hana-cli-vscode-mcp`) — VS Code Marketplace MCP server extension (`SAPOSS.hana-cli-mcp`).

## Commands (Prefer Scoped Execution)

Avoid running the full test suite unless requested; run single test files or file-redirected suites to save context tokens.

```bash
npm ci                                                          # Reproducible install

# Scoped tests (preferred)
npx mocha --config=tests/.mocharc.json tests/<cmd>.Test.js      # Single CLI test
npx mocha --config=tests/.mocharc.json tests/utils/<u.Test.js>  # Single util test
npx mocha --config=tests/.mocharc.json tests/routes/<r.Test.js> # Single route test
npm run test:grep -- "<pattern>"                                # Filter by test name
npm run test:output                                             # Full suite -> test-output.txt
npm run test:json                                               # Full suite -> test-results.json

# Suites & coverage (c8, 80% threshold)
npm run test:cli            # CLI tests
npm run test:utils          # Utility tests
npm run test:routes         # Route tests
npm run test:e2e            # E2E tests (skipped in CI)
npm run coverage            # c8 coverage report
npm run coverage:check      # Enforce 80% lines/functions/branches

# Quality, Subprojects & Generators
npm run lint                # ESLint 10 flat config (eslint.config.js)
npm run lint:fix            # Auto-fix lint issues
npm run validate:i18n:quiet # Validate i18n bundles (10 locales: en, de, es, fr, hi, ja, ko, pl, pt, zh)
npm run types               # Emit TypeScript declarations to types/
npm run build --prefix mcp-server   # Build MCP server (mcp-server/src -> build/)
npm run build:vue           # Build Vue 3 SPA (app/vue/)
npm test --prefix app/vue   # Run Vue Vitest unit tests
npm run build:vscode        # Bundle VS Code extension (webview + extension + i18n)
npm run package:vscode      # Package vscode-extension/*.vsix
npm run generate:agent-instructions # Regenerate agent-instructions/
npm run release:prepare -- --help   # Prepare release across root, mcp-server, server.json, CHANGELOG
```

## Architecture & Key Patterns

- **Lazy Loading (`bin/cli.js`, `bin/*.js`)**: Import only `utils/base-lite.js` (and `utils/doc-linker.js`) at module top-level. Dynamically `await import('../utils/base.js')` inside `handler(argv)` and command functions.
- **Database Abstraction (`utils/database/index.js`)**: Factory selecting `hanaDirect.js`, `hanaCDS.js`, `postgres.js`, or `sqlite.js` based on profile.
- **Connection Resolution (`utils/connections.js`)**: 6-step fallback: `default-env-admin.json` (`--admin`), `.cdsrc-private.json`, `.env` / `VCAP_SERVICES`, `--conn`, `default-env.json` (current/parent dirs), `~/.hana-cli/default.json`.
- **i18n (`_i18n/`)**: All user-facing output uses `baseLite.bundle.getText(key, [params])` or `base.bundle.getText(key, [params])` across 10 languages (`en` default + `de`, `es`, `fr`, `hi`, `ja`, `ko`, `pl`, `pt`, `zh`).

## Hard Rules & Gotchas

- **`default-env.json` credentials**: Never write or commit real credentials to `default-env*.json`. A PreToolUse hook blocks edits to `default-env*.json`; use `hana-cli connect` instead.
- **SQL Injection Guard**: Always use prepared statements (`preparePromisified` / `statementExecPromisified`) and validate identifiers with `base.sqlInjection.isAcceptableParameter()`.
- **Connection Cleanup**: Every `await base.createDBConnection()` must pair with `base.end()` on success and `base.error(error)` in `catch`.
- **MCP Server Logging**: Never use `console.log()` in `mcp-server/src/**` (corrupts STDIO JSON-RPC). Always use `console.error()`.
- **ESM Mocking**: Use `esmock` (not `sinon.stub()` on module namespaces) to mock ESM imports in `tests/`.
- **Docs Subproject**: `docs/` has its own `package.json`; run `npm install` in `docs/` before `npm --prefix docs run docs:build`.

## Development Guides (`.github/instructions/`)

- `cli-command-development.instructions.md` — Adding CLI commands (or use skill `new-command`)
- `testing.instructions.md` — Mocha + `esmock` + `supertest` test patterns
- `route-development.instructions.md` — Express 5 REST API endpoints
- `vue-ui-development.instructions.md` — Vue 3 + UI5 Web Components SPA (`app/vue/`)
- `vscode-extension.instructions.md` — VS Code extension & custom editors (`vscode-extension/`)
- `mcp-server-development.instructions.md` — Tiered MCP server & JSON-RPC rules
- `i18n-translation-management.instructions.md` — i18n property bundles
- `release-management.instructions.md` — Release workflow (or use skill `release`)
