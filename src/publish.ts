import { $ } from "bun";
import { existsSync, statSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getDefaultPublish, getLitterboxTime } from "./env.ts";

export const PUBLISHERS = ["uguu", "litterbox", "funnel", "none"] as const;
export type Publisher = (typeof PUBLISHERS)[number];

export type PublishResult = {
  url: string;
  via: "passthrough" | "rewrite" | Publisher;
  source: string;
  teardown?: () => Promise<void>;
};

const UA = "clarity-api-mcp/0.1.0";

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function isRemoteUrl(value: string): boolean {
  if (/^[a-zA-Z]:[\\/]/.test(value)) return false;
  return /^[a-z][a-z0-9+.-]*:/i.test(value) && !value.toLowerCase().startsWith("file:");
}

export function resolveLocalPath(value: string): string {
  if (value.toLowerCase().startsWith("file:")) {
    return fileURLToPath(value);
  }
  const expanded = expandHome(value);
  return isAbsolute(expanded) ? expanded : join(process.cwd(), expanded);
}

export function rewriteDirectUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return raw;
  }

  if (url.hostname === "tmpfiles.org" && !url.pathname.startsWith("/dl/")) {
    url.pathname = `/dl${url.pathname}`;
    return url.toString();
  }

  const dropboxHost = url.hostname.replace(/^www\./, "");
  if (dropboxHost === "dropbox.com" || dropboxHost.endsWith(".dropbox.com")) {
    if (url.hostname.includes("dropboxusercontent")) return raw;
    url.hostname = "dl.dropboxusercontent.com";
    url.searchParams.delete("raw");
    url.searchParams.set("dl", "1");
    return url.toString();
  }

  return raw;
}

export async function resolvePublicMedia(opts: {
  value: string;
  publish?: Publisher;
  kind: "image" | "video";
}): Promise<PublishResult> {
  if (isHttpUrl(opts.value)) {
    const rewritten = rewriteDirectUrl(opts.value);
    return {
      url: rewritten,
      via: rewritten === opts.value ? "passthrough" : "rewrite",
      source: opts.value,
    };
  }

  if (isRemoteUrl(opts.value)) {
    throw new Error(`${opts.kind} must be an http(s) URL or a local file path`);
  }

  const path = resolveLocalPath(opts.value);
  if (!existsSync(path) || !statSync(path).isFile()) {
    throw new Error(`Local ${opts.kind} not found: ${path}`);
  }

  const publisher = opts.publish ?? getDefaultPublish();
  if (publisher === "none") {
    throw new Error(
      `Local ${opts.kind} ${path} is not reachable by Clarity. Set publish to "uguu", "litterbox", or "funnel".`,
    );
  }
  if (publisher === "uguu") return publishUguu(path);
  if (publisher === "litterbox") return publishLitterbox(path);
  return publishFunnel(path);
}

async function publishUguu(path: string): Promise<PublishResult> {
  const { stdout, stderr, exitCode } = await $`
    curl -sS -A ${UA} -F ${`files[]=@${path}`} "https://uguu.se/upload?output=json"
  `
    .nothrow()
    .quiet();
  if (exitCode !== 0) {
    throw new Error(`uguu upload failed: ${stderr.toString().trim() || `curl exited ${exitCode}`}`);
  }
  const text = stdout.toString("utf8").trim();
  const url = extractUguuUrl(text);
  if (!url) throw new Error(`uguu did not return a URL: ${text.slice(0, 400)}`);
  return { url, via: "uguu", source: path };
}

function extractUguuUrl(text: string): string | null {
  try {
    const parsed = JSON.parse(text) as {
      url?: unknown;
      files?: Array<{ url?: unknown }>;
    };
    if (typeof parsed.url === "string" && isHttpUrl(parsed.url)) return parsed.url;
    const first = parsed.files?.[0]?.url;
    if (typeof first === "string" && isHttpUrl(first)) return first;
  } catch {
    const match = text.match(/https?:\/\/\S+/);
    if (match && isHttpUrl(match[0])) return match[0];
  }
  return null;
}

async function publishLitterbox(path: string): Promise<PublishResult> {
  const time = getLitterboxTime();
  const { stdout, stderr, exitCode } = await $`
    curl -sS -A ${UA} \
      -F "reqtype=fileupload" \
      -F ${`time=${time}`} \
      -F ${`fileToUpload=@${path}`} \
      "https://litterbox.catbox.moe/resources/internals/api.php"
  `
    .nothrow()
    .quiet();
  if (exitCode !== 0) {
    throw new Error(`litterbox upload failed: ${stderr.toString().trim() || `curl exited ${exitCode}`}`);
  }
  const url = stdout.toString("utf8").trim();
  if (!isHttpUrl(url)) {
    throw new Error(`litterbox did not return a URL: ${url.slice(0, 400)}`);
  }
  return { url, via: "litterbox", source: path };
}

async function publishFunnel(path: string): Promise<PublishResult> {
  const slug = `clarity-${crypto.randomUUID().slice(0, 8)}`;
  const setPath = `/${slug}`;
  const { stdout, stderr, exitCode } = await $`
    tailscale funnel --bg --yes --set-path ${setPath} ${path}
  `
    .nothrow()
    .quiet();
  if (exitCode !== 0) {
    throw new Error(
      `tailscale funnel failed: ${stderr.toString().trim() || stdout.toString().trim() || `exited ${exitCode}`}. Funnel must be enabled; Serve is tailnet-only and Clarity cannot fetch it.`,
    );
  }

  const url = await funnelPublicUrl(setPath, stdout.toString("utf8"));
  if (!url) {
    await teardownFunnel(setPath);
    throw new Error("tailscale funnel started but no public HTTPS URL was found in status");
  }

  return {
    url,
    via: "funnel",
    source: path,
    teardown: async () => {
      await teardownFunnel(setPath);
    },
  };
}

async function funnelPublicUrl(setPath: string, startOutput: string): Promise<string | null> {
  const fromStart = startOutput.match(/https:\/\/[^\s]+/i);
  if (fromStart) return joinFunnelUrl(fromStart[0], setPath);

  const { stdout, exitCode } = await $`tailscale funnel status --json`.nothrow().quiet();
  if (exitCode !== 0) return null;
  try {
    const status = JSON.parse(stdout.toString("utf8")) as { Web?: Record<string, unknown> };
    const host = Object.keys(status.Web ?? {}).find((key) => key.startsWith("https://"));
    if (host) return joinFunnelUrl(host, setPath);
  } catch {
    // fall through
  }
  return null;
}

function joinFunnelUrl(base: string, setPath: string): string {
  const url = new URL(base.includes("://") ? base : `https://${base}`);
  url.pathname = setPath;
  return url.toString();
}

async function teardownFunnel(setPath: string): Promise<void> {
  await $`tailscale funnel --yes --set-path ${setPath} off`.nothrow().quiet();
}

function expandHome(path: string): string {
  if (path === "~") return Bun.env.HOME ?? Bun.env.USERPROFILE ?? path;
  if (path.startsWith("~/") || path.startsWith("~\\")) {
    const home = Bun.env.HOME ?? Bun.env.USERPROFILE;
    if (home) return join(home, path.slice(2));
  }
  return path;
}
