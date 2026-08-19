import { join } from "node:path";

const PACKAGE_ROOT = join(import.meta.dir, "..");

/**
 * Load `.env` / `.env.local` from this package even when a coding agent
 * launches the MCP server with a different cwd. Existing process env wins.
 */
export async function loadPackageEnv(): Promise<void> {
  for (const name of [".env", ".env.local"] as const) {
    const path = join(PACKAGE_ROOT, name);
    if (!(await Bun.file(path).exists())) continue;
    if (typeof process.loadEnvFile === "function") {
      process.loadEnvFile(path);
      continue;
    }
    applyEnvText(await Bun.file(path).text());
  }
}

function applyEnvText(text: string): void {
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (!key || process.env[key] !== undefined) continue;
    process.env[key] = unquote(line.slice(eq + 1).trim());
  }
}

function unquote(value: string): string {
  if (value.length >= 2) {
    const start = value[0];
    const end = value[value.length - 1];
    if ((start === `"` && end === `"`) || (start === `'` && end === `'`) || (start === "`" && end === "`")) {
      return value.slice(1, -1);
    }
  }
  return value;
}

export function packageRoot(): string {
  return PACKAGE_ROOT;
}

export function getApiKey(): string {
  const key = Bun.env.CLARITY_API_KEY ?? Bun.env.CAI_API_KEY;
  if (!key?.trim()) {
    throw new Error(
      "CLARITY_API_KEY is required. Put it in this package's .env or the MCP env block. CAI_API_KEY is also accepted.",
    );
  }
  return key.trim();
}

export function getBaseUrl(): string {
  return (Bun.env.CLARITY_BASE_URL ?? "https://api-upscale.clarityai.co").replace(/\/+$/, "");
}

export function getTimeoutMs(): number {
  const parsed = Number.parseInt(Bun.env.CLARITY_TIMEOUT ?? "300000", 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error("CLARITY_TIMEOUT must be a positive integer (milliseconds)");
  }
  return parsed;
}

export function getDefaultOutputDir(): string | undefined {
  const dir = Bun.env.CLARITY_OUTPUT_DIR?.trim();
  return dir ? dir : undefined;
}

export function getDefaultPublish(): "uguu" | "litterbox" | "funnel" | "none" {
  const value = (Bun.env.CLARITY_PUBLISH ?? "uguu").trim().toLowerCase();
  if (value === "uguu" || value === "litterbox" || value === "funnel" || value === "none") {
    return value;
  }
  throw new Error('CLARITY_PUBLISH must be "uguu", "litterbox", "funnel", or "none"');
}

export function getLitterboxTime(): "1h" | "12h" | "24h" | "72h" {
  const value = (Bun.env.CLARITY_LITTERBOX_TIME ?? "1h").trim().toLowerCase();
  if (value === "1h" || value === "12h" || value === "24h" || value === "72h") {
    return value;
  }
  throw new Error('CLARITY_LITTERBOX_TIME must be "1h", "12h", "24h", or "72h"');
}

await loadPackageEnv();
