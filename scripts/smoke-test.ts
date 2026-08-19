#!/usr/bin/env bun
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { join } from "node:path";
import { packageRoot } from "../src/env.ts";

const live = Bun.argv.includes("--live");
const serverPath = join(packageRoot(), "src/index.ts");

const transport = new StdioClientTransport({
  command: "bun",
  args: [serverPath],
  env: { ...process.env },
});

const client = new Client({ name: "clarity-api-smoke", version: "0.0.1" });

try {
  await client.connect(transport);
  const tools = await client.listTools();
  const names = tools.tools.map((tool) => tool.name).sort();
  console.error("tools:", names.join(", "));

  const expected = ["clarity_list_models", "clarity_upscale"];
  for (const name of expected) {
    if (!names.includes(name)) {
      throw new Error(`missing tool: ${name}`);
    }
  }

  const listed = await client.callTool({ name: "clarity_list_models", arguments: {} });
  const listText = listed.content?.[0] && "text" in listed.content[0] ? listed.content[0].text : "";
  if (!listText.includes("crystal-video") || !listText.includes("clarity-pro")) {
    throw new Error("clarity_list_models did not include every mode");
  }
  console.error("list_models: ok");

  if (live) {
    const apiKey = process.env.CLARITY_API_KEY ?? process.env.CAI_API_KEY;
    if (!apiKey) {
      throw new Error("--live requires CLARITY_API_KEY");
    }
    const result = await client.callTool({
      name: "clarity_upscale",
      arguments: {
        mode: "crystal",
        image: "https://www.clarityai.co/social_share.png",
        scale_factor: 2,
        include_raw_response: true,
      },
    });
    const text = result.content?.[0] && "text" in result.content[0] ? result.content[0].text : "";
    console.error("live upscale:", text);
    if (result.isError) {
      throw new Error("live upscale failed");
    }
  } else {
    console.error("skipping live API call (pass --live to charge a real upscale)");
  }

  await client.close();
  console.error("smoke test passed");
} catch (error) {
  console.error("smoke test failed", error);
  process.exit(1);
}
