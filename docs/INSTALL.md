# Install

This package exposes two MCP tools against Clarity AI's single upscale endpoint:

- `clarity_list_models`
- `clarity_upscale` (`crystal`, `crystal-video`, `clarity`/`creative`, `clarity-pro`)

## Prerequisites

- Bun 1.1 or newer (`bun --version`)
- A Clarity AI API key from https://clarityai.co/api

## Local install

```bash
git clone https://github.com/thomastraum/clarity-api-mcp.git
cd clarity-api-mcp
bun install
cp .env.example .env
```

Set `CLARITY_API_KEY` in `.env`. Do not commit that file.

Replace `/absolute/path/to/clarity-api-mcp` below with the real clone path.

## Claude Desktop / Claude Code

Add to your MCP config (Claude Desktop: `claude_desktop_config.json`; Claude Code: `.mcp.json` or user settings):

```json
{
  "mcpServers": {
    "clarity-api": {
      "command": "bun",
      "args": ["/absolute/path/to/clarity-api-mcp/src/index.ts"]
    }
  }
}
```

To keep the key out of the package `.env`:

```json
{
  "mcpServers": {
    "clarity-api": {
      "command": "bun",
      "args": ["/absolute/path/to/clarity-api-mcp/src/index.ts"],
      "env": {
        "CLARITY_API_KEY": "your-key-here"
      }
    }
  }
}
```

Restart the agent after changing MCP config.

## Cursor

Cursor Settings → MCP → add a server, or edit `mcp.json`:

```json
{
  "mcpServers": {
    "clarity-api": {
      "command": "bun",
      "args": ["/absolute/path/to/clarity-api-mcp/src/index.ts"]
    }
  }
}
```

## Codex / Grok

```toml
[mcp_servers.clarity_api]
command = "bun"
args = ["/absolute/path/to/clarity-api-mcp/src/index.ts"]

[mcp_servers.clarity_api.env]
CLARITY_API_KEY = "your-key-here"
```

On Windows, escape backslashes in TOML strings. Restart the agent after changing config.

If startup fails with a handshake error, first confirm `bun` is on `PATH` and that `src/index.ts` exists.

## Verify

```bash
bun test
bun run smoke-test
```

`smoke-test` only lists tools and models. `bun run smoke-test -- --live` spends credits on a real upscale.
