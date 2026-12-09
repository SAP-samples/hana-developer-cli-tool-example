# Workspace Copilot Instructions

These instructions apply to all work in this repository. For the complete canonical project guide, see **[AGENTS.md](../AGENTS.md)**.

## Project Context

- **Runtime & Stack**: Node.js `>=22.0.0` (Node 24 LTS recommended), pure ESM (`"type": "module"`), SAP CAP 10 (`@sap/cds` ^10.x, `@cap-js/hana` ^3.x), TypeScript 7 (`mcp-server/`, `vscode-extension/`).
- **Five Surfaces**:
  1. **CLI** (`bin/`) — 185+ yargs commands with lazy loading (`base-lite.js` at top level, dynamic `await import('../utils/base.js')` in handlers).
  2. **Interactive REPL** (`hana-cli interactive`) — Menu-driven discovery and presets.
  3. **Web UI & REST API** (`routes/` + `app/vue/`) — Express 5 endpoints + Vue 3.5 / `@ui5/webcomponents` 2.7 SPA.
  4. **VS Code Extension** (`vscode-extension/`) — Custom editors for HANA artifacts (`.hdbcalculationview`, `.hdbtable`, `.hdbview`, etc.) bundled into a `.vsix`.
  5. **MCP Server** (`mcp-server/src/`) — Tiered MCP server (`hana_execute` router + Tier-1 tools + `hana_discover_by_category`).
- **Related Repositories**:
  - [`SAP-samples/hana-cli-claude-plugin`](https://github.com/SAP-samples/hana-cli-claude-plugin) (`../hana-cli-claude-plugin`) — Claude Code plugin wrapping `hana-cli-mcp` (mirrors `plugin/`).
  - [`SAP-samples/hana-cli-vscode-mcp`](https://github.com/SAP-samples/hana-cli-vscode-mcp) (`../hana-cli-vscode-mcp`) — VS Code MCP Server extension (`SAPOSS.hana-cli-mcp`).

## Core Rules
- **Pure ESM**: Use `import`/`export` with `.js` extensions; never use `require()` or `module.exports`.
- **i18n**: All user-facing text in `bin/` and `utils/` must use `bundle.getText()` (`_i18n/*.properties` across 10 languages: `en`, `de`, `es`, `fr`, `hi`, `ja`, `ko`, `pl`, `pt`, `zh`).
- **SQL Safety**: Always use prepared statements and validate dynamic identifiers with `base.sqlInjection.isAcceptableParameter()`.
- **Credentials**: Never write or commit real credentials to `default-env*.json`.
- **MCP Logging**: Never use `console.log()` in `mcp-server/src/**` — use `console.error()` so STDIO JSON-RPC is not corrupted.
- **Surgical Changes**: Keep changes minimal and consistent with surrounding code; consult `.github/instructions/*.instructions.md` for area-specific rules.

## Testing and Validation
- Run **targeted tests** (`npx mocha --config=tests/.mocharc.json tests/<name>.Test.js`); do not run the full test suite unless requested.
- When running broader test suites, prefer `npm run test:output` (writes `test-output.txt`) or `npm run test:json` (writes `test-results.json`).
- Use `esmock` for mocking ESM imports in unit tests.
- Validate i18n changes with `npm run validate:i18n:quiet` and lint with `npm run lint`.

## Database Operations and Inspection
- Prefer `hana-cli` MCP tools (`hana_status`, `hana_tables`, `hana_inspectTable`, `hana_querySimple`, `hana_execute`) or `node bin/cli.js <command>` for live database inspection.
- Always pass SQL via the `--query` flag: `hana-cli querySimple --query "SELECT TOP 10 * FROM DUMMY" --output json --quiet` (never positional arguments).
