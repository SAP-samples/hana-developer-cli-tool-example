# Specialized Agents

For the repository-wide instructions loaded by OpenCode and other coding harnesses, see the root **[AGENTS.md](../AGENTS.md)**.

This repository provides specialized agents in `.opencode/agents/` (for OpenCode V2) and `.github/agents/` (for GitHub Copilot) to keep changes aligned with project conventions:

## Available Agents

- **Code Reviewer** (`.opencode/agents/code-reviewer.md`, `.claude/agents/code-reviewer.md`)
  - Read-only review of branch changes against CLI command structure, SQL injection guards, i18n compliance, ESM lazy loading, and test coverage.

- **CLI Agent** (`.opencode/agents/cli.md`, `.github/agents/cli.agent.md`)
  - Use for CLI commands in `bin/`, routes in `routes/`, utilities in `utils/`, Vue UI in `app/vue/`, or related tests.
  - Enforces i18n text handling, SQL injection checks, and lazy-loading patterns.

- **MCP Agent** (`.opencode/agents/mcp.md`, `.github/agents/mcp.agent.md`)
  - Use for MCP server code in `mcp-server/src/**` and cross-repo MCP integrations (`plugin/`, `hana-cli-claude-plugin`, `hana-cli-vscode-mcp`).
  - Ensures STDIO JSON-RPC compliance (`console.error` only) and tiered tool registration patterns.

- **DocOps Agent** (`.opencode/agents/docops.md`, `.github/agents/docops.agent.md`)
  - Use for documentation updates under `docs/`, VitePress config under `docs/.vitepress/`, or portable `agent-instructions/`.

- **Tooling Agent** (`.opencode/agents/tooling.md`, `.github/agents/tooling.agent.md`)
  - Use for tooling configs (`eslint.config.js`, `.c8rc.json`, `tsconfig.json`), automation scripts in `scripts/`, `vscode-extension/` build config, and GitHub workflows.

- **Version Maintenance Agent** (`.opencode/agents/release.md`, `.github/agents/version-maintenance.agent.md`)
  - Use for version bumps (`npm run release:prepare`), `package.json` / `mcp-server/package.json` / `server.json` synchronization, and `CHANGELOG.json` / `CHANGELOG.md` maintenance.

- **E2E Test Agent** (`.opencode/agents/e2e-test.md`, `.github/agents/e2e-test-agent/e2e-test-agent.agent.md`)
  - Use for creating, running, and validating interactive end-to-end tests in `tests/e2e/`.
