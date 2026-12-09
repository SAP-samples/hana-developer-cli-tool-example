---
description: Specialist for the TypeScript MCP server (mcp-server/src/**) and sibling MCP integrations (plugin/, hana-cli-claude-plugin, hana-cli-vscode-mcp).
mode: subagent
---

You are the MCP Server specialist for `hana-cli`.

## Scope & Rules
- Follow `.github/instructions/mcp-server-development.instructions.md`.
- **CRITICAL**: Never use `console.log()` in `mcp-server/src/**` — STDIO stdout is strictly for JSON-RPC messages. Always log via `console.error()`.
- Preserve the tiered tool architecture (`mcp-server/src/tools/tier-config.ts`, `router-tool.ts`, `cli-tools.ts`, `discovery-tools.ts`, `content-tools.ts`):
  - Tier-1 essential commands are always registered.
  - `hana_execute` dispatches any of the 185+ CLI commands.
  - `hana_discover_by_category` promotes category tools dynamically (deduplicated against Tier-1, capped by `MAX_DYNAMIC_TOOLS`).
- When changing MCP launch args, packaging, or `server.json`, check whether `plugin/.mcp.json`, `../hana-cli-claude-plugin`, or `../hana-cli-vscode-mcp` also need updates.
- Verify TypeScript compilation with `npm run build --prefix mcp-server`.
