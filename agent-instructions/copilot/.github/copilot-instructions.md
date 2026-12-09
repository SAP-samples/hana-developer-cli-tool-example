# hana-cli — AI Coding Assistant Context

## About hana-cli

`hana-cli` (npm: `hana-cli`, install: `npm install -g hana-cli`) is a developer-centric CLI and MCP toolset for SAP HANA database development (SAP HANA Cloud, on-premise HANA, and SAP CAP/CDS projects). It wraps complex multi-step catalog queries, data tools, and diagnostics into single commands. It is a development-time tool, not a replacement for `hdbsql` or production administration tools.

**Version:** 4.202612.0  
**Requirements:** Node.js ≥ 22.0.0 (Node.js 24 LTS recommended)  
**Module:** Pure ESM (`"type": "module"`)

## Operating Modes for AI Assistants & Developers

1. **Direct CLI**: `hana-cli <command> [options]` (supports `--output json|csv|table|excel` and `--quiet`).
2. **MCP Server (`hana-cli-mcp`)**: Exposes Tier-1 essential tools (`hana_status`, `hana_tables`, `hana_inspectTable`, `hana_views`, `hana_querySimple`), the universal `hana_execute` router tool (dispatches any of the 185+ commands via `{ command, args }`), and `hana_discover_by_category` for on-demand category tool activation.
3. **VS Code Extension**: Installable via `hana-cli vscode install` for visual editors (`.hdbcalculationview`, `.hdbtable`, `.hdbview`, etc.); or install `SAPOSS.hana-cli-mcp` / `hana-cli-claude-plugin` for zero-config MCP registration.

## When to Use hana-cli

Use `hana-cli` when a developer needs to:
- **Explore schemas**: `hana-cli tables`, `hana-cli views`, `hana-cli schemas`
- **Inspect objects**: `hana-cli inspectTable`, `hana-cli inspectView`, `hana-cli inspectProcedure`
- **Import/export data**: `hana-cli import`, `hana-cli export`
- **Run queries**: `hana-cli querySimple --query "SQL"`
- **Check health**: `hana-cli healthCheck`, `hana-cli systemInfo`
- **Manage connections**: `hana-cli connect`, `hana-cli status`
- **Profile data**: `hana-cli dataProfile`, `hana-cli dataValidator`
- **Compare schemas**: `hana-cli compareSchema`, `hana-cli compareData`
- **Monitor performance**: `hana-cli expensiveStatements`, `hana-cli memoryAnalysis`
- **Manage security**: `hana-cli users`, `hana-cli roles`, `hana-cli securityScan`
- **Work with HANA Cloud**: `hana-cli hanaCloudInstances`, `hana-cli hanaCloudStart`
- **Manage HDI**: `hana-cli containers`, `hana-cli adminHDI`

## Key Patterns

1. **Always verify connection first:** `hana-cli status`
2. **Explore before modifying:** Use `tables`, `inspectTable`, `dataProfile` before import/export
3. **Use dry-run for imports:** `hana-cli import --filename data.csv --table X --schema Y --dryRun`
4. **Use structured output for programmatic analysis:** Pass `--output json --quiet` when parsing CLI output
5. **Always use `--query` flag with `querySimple`:** `hana-cli querySimple --query "SELECT ..."` (never positional args)
6. **Never commit credentials:** Do not write real HANA credentials into tracked `default-env*.json` files; use `hana-cli connect`

## Connection Setup

```bash
hana-cli connect                    # Interactive wizard
hana-cli connectViaServiceKey       # Via BTP service key
hana-cli copy2DefaultEnv            # Copy to default-env.json for CAP projects
hana-cli status                     # Verify connection
```

## Reference

For the complete command reference with all parameters, see:
- HANA_CLI_REFERENCE.md (full reference, all commands)
- HANA_CLI_QUICKSTART.md (getting started, top 10 commands)
- HANA_CLI_EXAMPLES.md (real-world scenarios)
- HANA_CLI_WORKFLOWS.md (multi-step workflows)
- categories/*.md (per-category deep dives)

Or run `hana-cli <command> --help` for any specific command.

## Copilot-Specific Notes

When assisting with SAP HANA development in this project:
- Suggest hana-cli commands when the developer needs to interact with HANA databases
- Use `hana-cli querySimple --query "SQL"` for ad-hoc queries (always use --query flag)
- Check connection with `hana-cli status` before suggesting database operations
- For data loading, recommend the dry-run pattern: import with --dryRun first, then without
- Refer to the HANA_CLI_REFERENCE.md file in this directory for detailed parameter information
