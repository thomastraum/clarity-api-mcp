import { describe, expect, test } from "bun:test";
import { extractResultUrl } from "../src/clarity.ts";
import {
  buildRequestBody,
  MODE_CATALOG,
  resolveMode,
  UpscaleInputSchema,
  type UpscaleInput,
} from "../src/models.ts";

function parse(input: Record<string, unknown>): UpscaleInput {
  return UpscaleInputSchema.parse(input) as UpscaleInput;
}

describe("modes", () => {
  test("catalog covers every official mode", () => {
    expect(MODE_CATALOG.map((entry) => entry.mode)).toEqual([
      "crystal",
      "crystal-video",
      "clarity",
      "clarity-pro",
    ]);
  });

  test("creative is a legacy alias for clarity", () => {
    expect(resolveMode("creative")).toBe("clarity");
  });
});

describe("validation", () => {
  test("crystal requires image", () => {
    expect(() => parse({ mode: "crystal" })).toThrow(/image/);
  });

  test("crystal-video requires video and rejects image", () => {
    expect(() => parse({ mode: "crystal-video", image: "https://ex.com/a.png" })).toThrow(/video/);
    expect(() =>
      parse({ mode: "crystal-video", video: "https://ex.com/a.mp4", image: "https://ex.com/a.png" }),
    ).toThrow(/not image/);
  });

  test("clarity-pro only allows 2/4/8/16", () => {
    expect(() => parse({ mode: "clarity-pro", image: "https://ex.com/a.png", scale_factor: 3 })).toThrow(
      /2, 4, 8, or 16/,
    );
  });

  test("crystal creativity is 0-10", () => {
    expect(() => parse({ mode: "crystal", image: "https://ex.com/a.png", creativity: -1 })).toThrow(/0-10/);
  });

  test("rejects missing local files", () => {
    expect(() => parse({ mode: "crystal", image: "./definitely-missing-photo.png" })).toThrow(/not found/);
  });

  test("accepts an existing local file", () => {
    const parsed = parse({ mode: "crystal", image: import.meta.path });
    expect(parsed.image).toBe(import.meta.path);
  });
});

describe("request body", () => {
  test("omits empty optionals", () => {
    const body = buildRequestBody(
      parse({
        mode: "clarity",
        image: "https://ex.com/a.png",
        prompt: "",
      }),
    );
    expect(body).toEqual({
      mode: "clarity",
      image: "https://ex.com/a.png",
    });
  });

  test("maps creative alias to clarity", () => {
    const body = buildRequestBody(
      parse({
        mode: "creative",
        image: "https://ex.com/a.png",
        style: "anime",
        scale_factor: 4,
      }),
    );
    expect(body.mode).toBe("clarity");
    expect(body.style).toBe("anime");
    expect(body.scale_factor).toBe(4);
  });

  test("crystal-video only sends video fields", () => {
    expect(
      buildRequestBody(
        parse({
          mode: "crystal-video",
          video: "https://ex.com/a.mp4",
          scale_factor: 2,
        }),
      ),
    ).toEqual({
      mode: "crystal-video",
      video: "https://ex.com/a.mp4",
      scale_factor: 2,
    });
  });
});

describe("result url", () => {
  test("prefers known keys", () => {
    expect(extractResultUrl({ image_url: "https://cdn.example/out.jpg", balance: 1 })).toBe(
      "https://cdn.example/out.jpg",
    );
  });

  test("walks nested objects", () => {
    expect(extractResultUrl({ data: { result: "https://cdn.example/out.png" } })).toBe(
      "https://cdn.example/out.png",
    );
  });

  test("ignores webhook URLs", () => {
    expect(
      extractResultUrl({
        webhook: "https://webhook.site/123",
        result_url: "https://cdn.example/out.jpg",
      }),
    ).toBe("https://cdn.example/out.jpg");
    expect(extractResultUrl({ webhook: "https://webhook.site/123" })).toBeNull();
  });
});
