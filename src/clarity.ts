import { $ } from "bun";
import { stat } from "node:fs/promises";
import { basename, dirname, extname, isAbsolute, join } from "node:path";
import { getApiKey, getBaseUrl, getDefaultOutputDir, getTimeoutMs } from "./env.ts";
import {
  buildRequestBody,
  resolveMode,
  type CanonicalMode,
  type UpscaleInput,
  type UpscaleOutput,
} from "./models.ts";
import { resolvePublicMedia, type PublishResult } from "./publish.ts";

const RESULT_URL_KEYS = [
  "url",
  "image",
  "image_url",
  "video",
  "video_url",
  "result",
  "result_url",
  "output",
  "output_url",
] as const;

const SKIP_URL_KEYS = new Set(["webhook", "callback", "callback_url"]);

export type ClarityApiResult = {
  status: number;
  data: unknown;
  text: string;
};

export async function postClarity(body: Record<string, unknown>): Promise<ClarityApiResult> {
  await assertCurl();
  const endpoint = getBaseUrl();
  const apiKey = getApiKey();
  const timeoutSec = Math.max(1, Math.ceil(getTimeoutMs() / 1000));
  const payload = new Response(JSON.stringify(body));

  // Official docs are a curl POST. Bun Shell interpolates the key as one
  // argument (no injection) and accepts a Response as stdin.
  const { stdout, stderr, exitCode } = await $`
    curl -sS -X POST ${endpoint} \
      -H "Content-Type: application/json" \
      -H ${`Authorization: Bearer ${apiKey}`} \
      --data-binary @- \
      -w ${"\n%{http_code}"} \
      --max-time ${String(timeoutSec)} \
      < ${payload}
  `
    .nothrow()
    .quiet();

  if (exitCode !== 0) {
    const detail = stderr.toString().trim() || stdout.toString().trim() || `curl exited ${exitCode}`;
    throw new Error(`Clarity request failed: ${detail}`);
  }

  const raw = stdout.toString("utf8");
  const nl = raw.lastIndexOf("\n");
  const statusText = (nl === -1 ? raw : raw.slice(nl + 1)).trim();
  const text = nl === -1 ? "" : raw.slice(0, nl);
  const status = Number.parseInt(statusText, 10);
  if (!Number.isFinite(status)) {
    throw new Error(`Clarity response missing HTTP status: ${raw.slice(0, 400)}`);
  }

  let data: unknown = text;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (status < 200 || status >= 300) {
    throw new Error(formatHttpError(status, data, text));
  }

  return { status, data, text };
}

export async function upscale(input: UpscaleInput): Promise<UpscaleOutput> {
  const mode = resolveMode(input.mode);
  let published: PublishResult | null = null;

  try {
    if (mode === "crystal-video" && input.video) {
      published = await resolvePublicMedia({ value: input.video, publish: input.publish, kind: "video" });
    } else if (input.image) {
      published = await resolvePublicMedia({ value: input.image, publish: input.publish, kind: "image" });
    }

    const requestInput: UpscaleInput =
      mode === "crystal-video"
        ? { ...input, video: published?.url ?? input.video }
        : { ...input, image: published?.url ?? input.image };

    const result = await postClarity(buildRequestBody(requestInput));
    const url = extractResultUrl(result.data);
    const billing = extractBilling(result.data);

    let note: string | null = null;
    if (input.webhook && !url) {
      note = "Webhook set; Clarity will POST the result to that URL instead of returning media here.";
    } else if (!url) {
      note = "No media URL in the response. Inspect raw_response or retry with include_raw_response.";
    }

    let saved_to: string | null = null;
    const dest = input.output_path ?? getDefaultOutputDir();
    if (url && dest && !input.webhook) {
      saved_to = await downloadResult(url, dest, mode);
    }

    return {
      mode,
      requested_mode: input.mode,
      url,
      credit_cost: billing.credit_cost,
      cost_usd: billing.cost_usd,
      balance: billing.balance,
      webhook: input.webhook ?? null,
      saved_to,
      published_url: published?.url ?? null,
      published_via: published?.via ?? null,
      note,
      ...(input.include_raw_response ? { raw_response: result.data } : {}),
    };
  } finally {
    await published?.teardown?.();
  }
}

export function extractResultUrl(data: unknown): string | null {
  const found = collectHttpUrls(data);
  return found[0] ?? null;
}

function collectHttpUrls(value: unknown, acc: string[] = [], depth = 0): string[] {
  if (depth > 6 || value == null) return acc;
  if (typeof value === "string") {
    if (/^https?:\/\//i.test(value) && !acc.includes(value)) acc.push(value);
    return acc;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectHttpUrls(item, acc, depth + 1);
    return acc;
  }
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    for (const key of RESULT_URL_KEYS) {
      if (key in record) collectHttpUrls(record[key], acc, depth + 1);
    }
    for (const [key, nested] of Object.entries(record)) {
      if ((RESULT_URL_KEYS as readonly string[]).includes(key) || SKIP_URL_KEYS.has(key)) continue;
      collectHttpUrls(nested, acc, depth + 1);
    }
  }
  return acc;
}

function extractBilling(data: unknown): {
  credit_cost: number | null;
  cost_usd: number | null;
  balance: number | null;
} {
  if (!data || typeof data !== "object") {
    return { credit_cost: null, cost_usd: null, balance: null };
  }
  const record = data as Record<string, unknown>;
  return {
    credit_cost: asNumber(record.credit_cost),
    cost_usd: asNumber(record.cost_usd),
    balance: asNumber(record.balance),
  };
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function formatHttpError(status: number, data: unknown, text: string): string {
  const detail =
    data && typeof data === "object"
      ? JSON.stringify(data)
      : text.trim() || "(empty body)";
  if (status === 401) {
    return `Clarity API 401 Unauthorized. Check CLARITY_API_KEY. ${detail}`;
  }
  if (status === 402) {
    return `Clarity API 402 Not enough credits. ${detail}`;
  }
  if (status === 400) {
    return `Clarity API 400 Bad request. ${detail}`;
  }
  return `Clarity API error ${status}: ${detail}`;
}

export async function downloadResult(url: string, outputPath: string, mode: CanonicalMode): Promise<string> {
  const dest = await resolveDownloadPath(outputPath, url, mode);
  await $`mkdir -p ${dirname(dest)}`.quiet();

  const timeoutSec = Math.max(1, Math.ceil(getTimeoutMs() / 1000));
  const { stderr, exitCode } = await $`
    curl -sS -L --fail ${url} -o ${dest} --max-time ${String(timeoutSec)}
  `
    .nothrow()
    .quiet();

  if (exitCode !== 0) {
    throw new Error(`Failed to save result to ${dest}: ${stderr.toString().trim() || `curl exited ${exitCode}`}`);
  }

  const file = Bun.file(dest);
  if (!(await file.exists()) || file.size === 0) {
    throw new Error(`Saved result is missing or empty: ${dest}`);
  }
  return dest;
}

async function resolveDownloadPath(outputPath: string, url: string, mode: CanonicalMode): Promise<string> {
  const expanded = expandHome(outputPath);
  const absolute = isAbsolute(expanded) ? expanded : join(process.cwd(), expanded);
  const trailingSep = /[\\/]$/.test(absolute);
  if (trailingSep || (await isExistingDir(absolute)) || extname(absolute) === "") {
    return join(absolute, filenameFromUrl(url, mode));
  }
  return absolute;
}

async function isExistingDir(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

function filenameFromUrl(url: string, mode: CanonicalMode): string {
  try {
    const name = basename(new URL(url).pathname);
    if (name && name !== "/" && extname(name)) return name;
  } catch {
    // fall through
  }
  const ext = mode === "crystal-video" ? "mp4" : "jpg";
  return `clarity-${mode}-${Date.now()}.${ext}`;
}

async function assertCurl(): Promise<void> {
  const { exitCode, stdout } = await $`which curl`.nothrow().quiet();
  if (exitCode !== 0 || !stdout.toString().trim()) {
    throw new Error("curl is required (Bun Shell). Install curl and make sure it is on PATH.");
  }
}

function expandHome(path: string): string {
  if (path === "~") return Bun.env.HOME ?? Bun.env.USERPROFILE ?? path;
  if (path.startsWith("~/") || path.startsWith("~\\")) {
    const home = Bun.env.HOME ?? Bun.env.USERPROFILE;
    if (home) return join(home, path.slice(2));
  }
  return path;
}
