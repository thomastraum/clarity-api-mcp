# Repository Guidelines

## Project Structure

- `src/index.ts` is the MCP stdio server (`clarity_list_models`, `clarity_upscale`).
- `src/models.ts` is the official mode catalog, Zod input/output schemas, and request-body builder.
- `src/clarity.ts` is the Bun Shell `curl` client, result-URL parser, and optional download.
- `src/publish.ts` turns local paths (and Dropbox/tmpfiles HTML pages) into raw public URLs via uguu, litterbox, or Tailscale Funnel.
- `src/env.ts` loads this package's `.env` / `.env.local` even when cwd is elsewhere.
- `.grok/skills/clarity-upscale/SKILL.md` is the companion agent skill.
- `scripts/smoke-test.ts` is a local MCP client handshake (add `--live` for a real API call).
- `docs/copy.txt` is a paste of the official API page. Treat it as the source of truth for modes and parameters.

## Build, Test, And Run

- Install with `bun install`.
- Run the server with `bun start` or `bun src/index.ts`.
- Tests: `bun test`.
- Handshake: `bun run smoke-test`.
- Live call: `bun run smoke-test -- --live` only when `CLARITY_API_KEY` is set and a paid upscale is intended.

## Coding Conventions

- Bun TypeScript, no `tsc` emit. Keep `#!/usr/bin/env bun` on the server and bin entry.
- Use Bun Shell (`import { $ } from "bun"`) for curl and `mkdir`. Always `.quiet()` so stdout stays MCP-only.
- Use `Bun.file` / `Bun.write` / `Bun.env` / `import.meta.dir` instead of Node helpers when they fit.
- Zod schemas for MCP input and output. Keep per-mode validation next to the schema it refines.
- Return `structuredContent` plus a JSON text fallback.
- Log diagnostics to stderr with `console.error`. Never write arbitrary stdout from the stdio server.

## Clarity And Secrets

- Never commit `CLARITY_API_KEY`, `CAI_API_KEY`, or `.env`.
- Prefer `CLARITY_API_KEY`. Accept `CAI_API_KEY` as an alias.
- `CLARITY_BASE_URL`, `CLARITY_TIMEOUT`, and `CLARITY_OUTPUT_DIR` are optional.
- Changes to modes, parameter ranges, endpoint URL, or billing field names are user-visible.

## Verification Rules

- For TypeScript or runtime changes, run `bun test`.
- For MCP startup changes, run `bun run smoke-test` (no API key required).
- For docs-only changes, read back the changed doc and check the diff.
- If a live Clarity check is needed, say explicitly that `--live` uses the configured key and spends credits.

## Agent Workflow

- Keep changes small and reviewable.
- Read `README.md`, `docs/INSTALL.md`, `docs/copy.txt`, `package.json`, and nearby code before changing install or API behavior.
- When troubleshooting agent MCP startup, first check the configured `bun` path and `src/index.ts` before investigating credentials.
