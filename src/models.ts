import { existsSync, statSync } from "node:fs";
import { z } from "zod";
import { isHttpUrl, isRemoteUrl, resolveLocalPath } from "./publish.ts";

export const CANONICAL_MODES = ["crystal", "crystal-video", "clarity", "clarity-pro"] as const;
export type CanonicalMode = (typeof CANONICAL_MODES)[number];

export const MODE_ALIASES = {
  creative: "clarity",
} as const satisfies Record<string, CanonicalMode>;

export const MODE_INPUTS = ["crystal", "crystal-video", "clarity", "creative", "clarity-pro"] as const;
export type ModeInput = (typeof MODE_INPUTS)[number];

export const PUBLISH_MODES = ["uguu", "litterbox", "funnel", "none"] as const;
export const OUTPUT_FORMATS = ["jpg", "png"] as const;
export const CLARITY_STYLES = ["default", "portrait", "anime"] as const;
export const POSTPROCESSING = ["none", "sharpen"] as const;
export const CLARITY_PRO_SCALES = [2, 4, 8, 16] as const;

export type ModeCatalogEntry = {
  name: string;
  mode: CanonicalMode;
  aliases: string[];
  media: "image" | "video";
  description: string;
  parameters: string[];
  example: Record<string, unknown>;
};

export const MODE_CATALOG: ModeCatalogEntry[] = [
  {
    name: "Crystal",
    mode: "crystal",
    aliases: [],
    media: "image",
    description:
      "High-precision upscaling that respects the original image. Exceptional for faces, skin, portraits, and products.",
    parameters: [
      'image: URL to the input image (required)',
      'mode: "crystal"',
      "scale_factor: value between 1 and 200 (optional, default: 2)",
      "creativity: value between 0 and 10 (optional, default: 0)",
      'output_format: "jpg" or "png" (optional, default: "jpg")',
      "target_megapixels: value between 0.001 and 1500 (optional, alternative to scale_factor)",
      "webhook: URL for receiving the result (optional)",
    ],
    example: {
      mode: "crystal",
      image: "https://website.com/image.png",
      scale_factor: 2,
      creativity: 0,
      output_format: "jpg",
    },
  },
  {
    name: "Crystal Video",
    mode: "crystal-video",
    aliases: [],
    media: "video",
    description:
      "High-precision video upscaling that respects the original video. Same crystal-clear technology, optimized for video.",
    parameters: [
      "video: URL to the input video (required)",
      'mode: "crystal-video"',
      "scale_factor: value between 1 and 200 (optional, default: 2)",
      "webhook: URL for receiving the result (optional)",
    ],
    example: {
      mode: "crystal-video",
      video: "https://website.com/video.mp4",
      scale_factor: 2,
    },
  },
  {
    name: "Clarity",
    mode: "clarity",
    aliases: ["creative"],
    media: "image",
    description:
      'Classic Clarity upscaler with fine-grained control. Mode accepts both "clarity" and "creative" (legacy alias).',
    parameters: [
      "image: URL to the input image (required)",
      'mode: "clarity" (or "creative", both work)',
      "creativity: value between -10 and 10",
      "resemblance: value between -10 and 10",
      "dynamic: value between -10 and 10",
      "fractality: value between -10 and 10",
      "scale_factor: value between 2 and 16",
      'style: "default", "portrait", or "anime"',
      'postprocessing: "none" or "sharpen" (optional)',
      "prompt: string (optional)",
      "webhook: URL for receiving the result (optional)",
    ],
    example: {
      mode: "clarity",
      image: "https://website.com/image.png",
      creativity: 0,
      resemblance: 0,
      dynamic: 0,
      fractality: 0,
      scale_factor: 2,
      style: "default",
      postprocessing: "none",
      prompt: "",
      webhook: "https://webhook.site/123",
    },
  },
  {
    name: "Clarity Pro",
    mode: "clarity-pro",
    aliases: [],
    media: "image",
    description:
      "Next-generation Clarity upscaler for portraits, skin, and top-quality results. $0.03 per output megapixel (minimum $0.03). Max output 64 MP (~8k).",
    parameters: [
      "image: URL to the input image (required)",
      'mode: "clarity-pro"',
      "creativity: value between -10 and 10 (optional, default: 0)",
      "scale_factor: 2, 4, 8 or 16 (optional, default: 2)",
      'output_format: "png" or "jpg" (optional, default: "png")',
      "webhook: URL for receiving the result (optional)",
    ],
    example: {
      mode: "clarity-pro",
      image: "https://website.com/image.png",
      creativity: 0,
      scale_factor: 2,
      output_format: "png",
    },
  },
];

export function resolveMode(mode: ModeInput): CanonicalMode {
  if (mode === "creative") return MODE_ALIASES.creative;
  return mode;
}

export function getModeEntry(mode: CanonicalMode): ModeCatalogEntry {
  const entry = MODE_CATALOG.find((item) => item.mode === mode);
  if (!entry) throw new Error(`Unknown mode: ${mode}`);
  return entry;
}

const httpUrl = z
  .string()
  .min(1)
  .refine((value) => isHttpUrl(value), "Must be an http(s) URL");

const mediaRef = z
  .string()
  .min(1)
  .describe("http(s) URL or local file path. Local files are published to a raw public URL first.");

export const UpscaleInputBaseSchema = z.object({
  mode: z
    .enum(MODE_INPUTS)
    .describe(
      'Upscaler mode: "crystal", "crystal-video", "clarity" (alias "creative"), or "clarity-pro". One POST endpoint; pick a mode.',
    ),
  image: mediaRef
    .optional()
    .describe(
      "Image URL or local file path. Required for crystal, clarity, creative, and clarity-pro. Local files are uploaded (default uguu) so Clarity can fetch raw image bytes.",
    ),
  video: mediaRef
    .optional()
    .describe(
      "Video URL or local file path. Required for crystal-video. Local files are published to a raw public URL first.",
    ),
  publish: z
    .enum(PUBLISH_MODES)
    .optional()
    .describe(
      'How to expose a local file as a raw public URL. "uguu" (default, 3h), "litterbox" (1h-72h), "funnel" (Tailscale Funnel, not Serve), "none" (URLs only). Dropbox share pages and tmpfiles.org HTML pages are rewritten to direct links.',
    ),
  scale_factor: z
    .number()
    .optional()
    .describe(
      "Upscale multiplier. Crystal/crystal-video: 1-200 (default 2). Clarity: 2-16. Clarity Pro: 2, 4, 8, or 16 (default 2).",
    ),
  creativity: z
    .number()
    .optional()
    .describe("Crystal: 0-10 (default 0). Clarity and Clarity Pro: -10 to 10 (default 0)."),
  output_format: z
    .enum(OUTPUT_FORMATS)
    .optional()
    .describe('Crystal default "jpg". Clarity Pro default "png". Not used by crystal-video or classic clarity.'),
  target_megapixels: z
    .number()
    .optional()
    .describe("Crystal only. 0.001-1500. Alternative to scale_factor."),
  resemblance: z.number().optional().describe("Clarity only. -10 to 10."),
  dynamic: z.number().optional().describe("Clarity only. -10 to 10."),
  fractality: z.number().optional().describe("Clarity only. -10 to 10."),
  style: z.enum(CLARITY_STYLES).optional().describe('Clarity only. "default", "portrait", or "anime".'),
  postprocessing: z.enum(POSTPROCESSING).optional().describe('Clarity only. "none" or "sharpen".'),
  prompt: z.string().optional().describe("Clarity only. Optional prompt."),
  webhook: httpUrl.optional().describe("If set, Clarity sends the result here instead of returning the media URL."),
  output_path: z
    .string()
    .min(1)
    .optional()
    .describe("Local file or directory to save the result. Ignored when webhook is set."),
  include_raw_response: z.boolean().optional().describe("Include the raw Clarity JSON in the tool result."),
});

export const UpscaleInputSchema = UpscaleInputBaseSchema.superRefine((data, ctx) => {
  const mode = resolveMode(data.mode);

  if (mode === "crystal-video") {
    if (!data.video) {
      ctx.addIssue({ code: "custom", path: ["video"], message: "crystal-video requires a video URL or local file" });
    } else {
      assertMediaRef(ctx, "video", data.video);
    }
    if (data.image) {
      ctx.addIssue({ code: "custom", path: ["image"], message: "crystal-video uses video, not image" });
    }
    if (data.scale_factor !== undefined && (data.scale_factor < 1 || data.scale_factor > 200)) {
      ctx.addIssue({ code: "custom", path: ["scale_factor"], message: "crystal-video scale_factor must be 1-200" });
    }
    rejectUnused(ctx, data, ["creativity", "output_format", "target_megapixels", "resemblance", "dynamic", "fractality", "style", "postprocessing", "prompt"]);
    return;
  }

  if (!data.image) {
    ctx.addIssue({ code: "custom", path: ["image"], message: `${mode} requires an image URL or local file` });
  } else {
    assertMediaRef(ctx, "image", data.image);
  }
  if (data.video) {
    ctx.addIssue({ code: "custom", path: ["video"], message: `${mode} uses image, not video` });
  }

  if (mode === "crystal") {
    if (data.scale_factor !== undefined && (data.scale_factor < 1 || data.scale_factor > 200)) {
      ctx.addIssue({ code: "custom", path: ["scale_factor"], message: "crystal scale_factor must be 1-200" });
    }
    if (data.creativity !== undefined && (data.creativity < 0 || data.creativity > 10)) {
      ctx.addIssue({ code: "custom", path: ["creativity"], message: "crystal creativity must be 0-10" });
    }
    if (data.target_megapixels !== undefined && (data.target_megapixels < 0.001 || data.target_megapixels > 1500)) {
      ctx.addIssue({
        code: "custom",
        path: ["target_megapixels"],
        message: "crystal target_megapixels must be 0.001-1500",
      });
    }
    rejectUnused(ctx, data, ["resemblance", "dynamic", "fractality", "style", "postprocessing", "prompt"]);
    return;
  }

  if (mode === "clarity") {
    for (const key of ["creativity", "resemblance", "dynamic", "fractality"] as const) {
      const value = data[key];
      if (value !== undefined && (value < -10 || value > 10)) {
        ctx.addIssue({ code: "custom", path: [key], message: `clarity ${key} must be -10 to 10` });
      }
    }
    if (data.scale_factor !== undefined && (data.scale_factor < 2 || data.scale_factor > 16)) {
      ctx.addIssue({ code: "custom", path: ["scale_factor"], message: "clarity scale_factor must be 2-16" });
    }
    rejectUnused(ctx, data, ["output_format", "target_megapixels"]);
    return;
  }

  if (mode === "clarity-pro") {
    if (data.creativity !== undefined && (data.creativity < -10 || data.creativity > 10)) {
      ctx.addIssue({ code: "custom", path: ["creativity"], message: "clarity-pro creativity must be -10 to 10" });
    }
    if (data.scale_factor !== undefined && !CLARITY_PRO_SCALES.includes(data.scale_factor as (typeof CLARITY_PRO_SCALES)[number])) {
      ctx.addIssue({
        code: "custom",
        path: ["scale_factor"],
        message: "clarity-pro scale_factor must be 2, 4, 8, or 16",
      });
    }
    rejectUnused(ctx, data, ["target_megapixels", "resemblance", "dynamic", "fractality", "style", "postprocessing", "prompt"]);
  }
});

function assertMediaRef(ctx: z.RefinementCtx, field: "image" | "video", value: string): void {
  if (isHttpUrl(value)) return;
  if (isRemoteUrl(value)) {
    ctx.addIssue({
      code: "custom",
      path: [field],
      message: `${field} must be an http(s) URL or a local file path`,
    });
    return;
  }
  const path = resolveLocalPath(value);
  if (!existsSync(path) || !statSync(path).isFile()) {
    ctx.addIssue({
      code: "custom",
      path: [field],
      message: `Local ${field} not found: ${path}`,
    });
  }
}

function rejectUnused(
  ctx: z.RefinementCtx,
  data: z.infer<typeof UpscaleInputBaseSchema>,
  keys: readonly (keyof z.infer<typeof UpscaleInputBaseSchema>)[],
): void {
  for (const key of keys) {
    if (data[key] !== undefined && data[key] !== "") {
      ctx.addIssue({
        code: "custom",
        path: [key],
        message: `${key} is not used by mode "${resolveMode(data.mode)}"`,
      });
    }
  }
}

export const UpscaleOutputSchema = z.object({
  mode: z.enum(CANONICAL_MODES),
  requested_mode: z.enum(MODE_INPUTS),
  url: z.string().nullable(),
  credit_cost: z.number().nullable(),
  cost_usd: z.number().nullable(),
  balance: z.number().nullable(),
  webhook: z.string().nullable(),
  saved_to: z.string().nullable(),
  published_url: z.string().nullable(),
  published_via: z.string().nullable(),
  note: z.string().nullable(),
  raw_response: z.unknown().optional(),
});

export const ListModelsOutputSchema = z.object({
  endpoint: z.string(),
  models: z.array(
    z.object({
      name: z.string(),
      mode: z.enum(CANONICAL_MODES),
      aliases: z.array(z.string()),
      media: z.enum(["image", "video"]),
      description: z.string(),
      parameters: z.array(z.string()),
      example: z.record(z.string(), z.unknown()),
    }),
  ),
});

export type UpscaleInput = z.infer<typeof UpscaleInputSchema>;
export type UpscaleOutput = z.infer<typeof UpscaleOutputSchema>;

export function buildRequestBody(input: UpscaleInput): Record<string, unknown> {
  const mode = resolveMode(input.mode);
  const body: Record<string, unknown> = { mode };

  if (mode === "crystal-video") {
    body.video = input.video;
    if (input.scale_factor !== undefined) body.scale_factor = input.scale_factor;
    if (input.webhook) body.webhook = input.webhook;
    return body;
  }

  body.image = input.image;

  if (mode === "crystal") {
    if (input.scale_factor !== undefined) body.scale_factor = input.scale_factor;
    if (input.creativity !== undefined) body.creativity = input.creativity;
    if (input.output_format) body.output_format = input.output_format;
    if (input.target_megapixels !== undefined) body.target_megapixels = input.target_megapixels;
    if (input.webhook) body.webhook = input.webhook;
    return body;
  }

  if (mode === "clarity") {
    if (input.creativity !== undefined) body.creativity = input.creativity;
    if (input.resemblance !== undefined) body.resemblance = input.resemblance;
    if (input.dynamic !== undefined) body.dynamic = input.dynamic;
    if (input.fractality !== undefined) body.fractality = input.fractality;
    if (input.scale_factor !== undefined) body.scale_factor = input.scale_factor;
    if (input.style) body.style = input.style;
    if (input.postprocessing) body.postprocessing = input.postprocessing;
    if (input.prompt !== undefined && input.prompt.length > 0) body.prompt = input.prompt;
    if (input.webhook) body.webhook = input.webhook;
    return body;
  }

  if (input.creativity !== undefined) body.creativity = input.creativity;
  if (input.scale_factor !== undefined) body.scale_factor = input.scale_factor;
  if (input.output_format) body.output_format = input.output_format;
  if (input.webhook) body.webhook = input.webhook;
  return body;
}
