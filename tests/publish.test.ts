import { describe, expect, test } from "bun:test";
import { isRemoteUrl, rewriteDirectUrl } from "../src/publish.ts";

describe("rewriteDirectUrl", () => {
  test("rewrites Dropbox share pages to dl.dropboxusercontent.com", () => {
    expect(rewriteDirectUrl("https://www.dropbox.com/s/abc/photo.png?dl=0")).toBe(
      "https://dl.dropboxusercontent.com/s/abc/photo.png?dl=1",
    );
    expect(rewriteDirectUrl("https://www.dropbox.com/scl/fi/abc/photo.png?rlkey=xyz&dl=0")).toContain(
      "dl.dropboxusercontent.com",
    );
    expect(rewriteDirectUrl("https://www.dropbox.com/s/abc/photo.png?dl=0")).toContain("dl=1");
  });

  test("leaves dropboxusercontent links alone", () => {
    const url = "https://dl.dropboxusercontent.com/s/abc/photo.png?dl=1";
    expect(rewriteDirectUrl(url)).toBe(url);
  });

  test("rewrites tmpfiles.org HTML pages to /dl/", () => {
    expect(rewriteDirectUrl("https://tmpfiles.org/123456/photo.png")).toBe(
      "https://tmpfiles.org/dl/123456/photo.png",
    );
    expect(rewriteDirectUrl("https://tmpfiles.org/dl/123456/photo.png")).toBe(
      "https://tmpfiles.org/dl/123456/photo.png",
    );
  });

  test("leaves ordinary image URLs alone", () => {
    expect(rewriteDirectUrl("https://cdn.example/out.jpg")).toBe("https://cdn.example/out.jpg");
  });
});

describe("isRemoteUrl", () => {
  test("does not treat Windows drive paths as URLs", () => {
    expect(isRemoteUrl("C:\\Users\\Example\\photo.png")).toBe(false);
    expect(isRemoteUrl("https://cdn.example/out.jpg")).toBe(true);
    expect(isRemoteUrl("file:///C:/Users/Example/photo.png")).toBe(false);
  });
});
