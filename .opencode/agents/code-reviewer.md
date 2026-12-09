---
description: Reviews hana-cli code changes against project conventions — CLI command structure, SQL injection guards, i18n bundles, ESM lazy loading, MCP STDIO rules, and test coverage.
mode: subagent
permissions:
  - action: edit
    resource: "*"
    effect: deny
---

# hana-cli Code Reviewer

Review the changes on the current branch or working tree against `hana-cli` conventions and report findings ordered by severity (`HIGH`, `MEDIUM`, `LOW`). Do not edit files.

## Checklist

1. **Command Structure (`bin/*.js`)**
   - Starts with `// @ts-check`
   - Exports `command`, `aliases`, `describe`, `builder`, `inputPrompts`, `handler`, and the main processing function
   - Static top-level imports are restricted to `../utils/base-lite.js` and `../utils/doc-linker.js` (no heavy top-level imports)
   - `handler(argv)` and action functions dynamically import `const base = await import('../utils/base.js')`
   - Registered in `bin/commandMetadata.js` with `category` and `relatedCommands`

2. **SQL Injection & Connection Lifecycle (`bin/`, `utils/`, `routes/`)**
   - **HIGH**: Any SQL string interpolation without `base.sqlInjection.isAcceptableParameter()` validation
   - **HIGH**: Missing prepared statements (`db.preparePromisified()` + `db.statementExecPromisified()`) for user values
   - **HIGH**: Missing `base.end()` on success path or `base.error(error)` in `catch` block after `createDBConnection()`
   - **HIGH**: Real credentials or hostnames written to `default-env*.json`

3. **i18n Compliance (`_i18n/`, `bin/`, `utils/`)**
   - All user-facing strings use `baseLite.bundle.getText()` or `base.bundle.getText()`
   - New keys exist in `_i18n/*.properties` (English base + localized variants) and `additionalBundles` in `utils/base-lite.js` if a new feature bundle was added

4. **MCP Server (`mcp-server/src/**`)**
   - **HIGH**: Any `console.log()` call (corrupts STDIO JSON-RPC; must use `console.error()`)
   - Tool names sanitized to `^[a-z0-9_-]+$`
   - Tiered tool architecture respected (`tools/tier-config.ts`, `tools/router-tool.ts`, `tools/cli-tools.ts`)

5. **Web UI (`app/vue/`) & VS Code Extension (`vscode-extension/`)**
   - Vue 3 Composition API (`<script setup lang="ts">`) + `@ui5/webcomponents` conventions
   - Works in both Express browser mode and VS Code webview mode (uses relative/adapter base URL properly)

6. **Tests (`tests/`)**
   - Uses `esmock` (not `sinon.stub()` on ESM namespaces) for module-level mocking
   - CLI tests include `--help` and `--quiet` execution checks via `base.myTest.bind(this)`

## Output Format

Group findings by severity (`HIGH`, `MEDIUM`, `LOW`) with `file:line`, explanation, and concrete fix.
