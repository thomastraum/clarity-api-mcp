---
name: clarity-upscale
description: >
  Upscale or enhance images/video with the Clarity AI MCP. Use when the user
  wants Clarity, Crystal, Crystal Video, Clarity Pro, local-file upscaling,
  or a raw public URL for Clarity. Triggers: /clarity-upscale, upscale this
  photo, enhance this image, crystal upscaler.
---

# Clarity upscale

Call the `clarity-api` MCP. Do not curl Clarity yourself.

## Input

- Pass a **local file path** or an `http(s)` URL as `image` / `video`.
- The server publishes local files to a **raw** URL (image/video bytes, not an HTML page) then calls Clarity.
- Default publisher is `uguu` (expires in 3 hours). Set `publish` only when the user asks:
  - `litterbox` — pick a 1h/12h/24h/72h host TTL
  - `funnel` — Tailscale **Funnel**, never Serve (Serve is tailnet-only; Clarity cannot fetch it)
  - `none` — URLs only; local paths will fail

## Links that must be raw

Clarity fetches the URL from its cloud. Preview/share pages fail.

- Dropbox `?dl=0` share pages: pass them anyway; the server rewrites to `dl.dropboxusercontent.com`.
- tmpfiles.org: pass them anyway; the server adds `/dl/`.
- Do not use 0x0.st from this agent (their ToS blocks AI clients).

## Modes

Use `clarity_list_models` if you need parameter ranges. Then `clarity_upscale`.
