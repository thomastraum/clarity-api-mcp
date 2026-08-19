#!/usr/bin/env bun
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { upscale } from "./clarity.ts";
import { getBaseUrl } from "./env.ts";
import {
  ListModelsOutputSchema,
  MODE_CATALOG,
  UpscaleInputSchema,
  UpscaleInputBaseSchema,
  UpscaleOutputSchema,
  type UpscaleInput,
} from "./models.ts";

const VERSION = "0.1.0";

const server = new McpServer({
  name: "clarity-api-mcp",
  version: VERSION,
});

server.registerTool(
  "clarity_list_models",
  {
    title: "List Clarity AI models",
    description:
      "List every Clarity AI upscaler mode on the single POST endpoint (crystal, crystal-video, clarity/creative, clarity-pro) with parameters and example bodies.",
    inputSchema: {},
    outputSchema: ListModelsOutputSchema,
    annotations: {
      readOnlyHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  async () => {
    const structuredContent = {
      endpoint: getBaseUrl(),
      models: MODE_CATALOG,
    };
    return {
      structuredContent,
      content: [{ type: "text" as const, text: JSON.stringify(structuredContent, null, 2) }],
    };
  },
);

server.registerTool(
  "clarity_upscale",
  {
    title: "Clarity AI upscale",
    description: [
      "Upscale an image or video with the Clarity AI API.",
      "One endpoint, four modes: crystal (faithful images), crystal-video, clarity (alias: creative, fine-grained sliders), clarity-pro (portraits/skin, $0.03/MP).",
      "image/video may be a public http(s) URL or a local file path.",
      "Local files are published to a raw (not HTML) URL first: default uguu (3h), or publish=litterbox / funnel (Tailscale Funnel, not Serve).",
      "Dropbox share pages and tmpfiles.org HTML pages are rewritten to direct file URLs.",
      "Optional webhook: result is POSTed there instead of returned.",
      "Optional output_path: download the result to disk when a URL is returned.",
    ].join(" "),
    inputSchema: UpscaleInputBaseSchema,
    outputSchema: UpscaleOutputSchema,
    annotations: {
      readOnlyHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
  },
  async (args) => {
    try {
      const parsed = UpscaleInputSchema.parse(args) as UpscaleInput;
      const structuredContent = await upscale(parsed);
      return {
        structuredContent,
        content: [{ type: "text" as const, text: JSON.stringify(structuredContent, null, 2) }],
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      console.error("clarity_upscale failed", message);
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify({ error: message, status: "failed" }, null, 2),
          },
        ],
        isError: true,
      };
    }
  },
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(`clarity-api-mcp ${VERSION} running on stdio (${getBaseUrl()})`);
}

main().catch((error) => {
  console.error("Fatal error", error);
  process.exit(1);
});
