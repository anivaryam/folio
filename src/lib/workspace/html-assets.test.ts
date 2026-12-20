import { afterEach, describe, expect, it, vi } from "vitest";
import { captureHtmlAssets, isRestoredImageSource, restoreHtmlAssets } from "./html-assets";
import { srcToBlob } from "@/lib/image-extractor/extractor";

vi.mock("@/lib/image-extractor/extractor", () => ({ srcToBlob: vi.fn() }));
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("temporary pasted-image drafts", () => {
  it("leaves ordinary HTML and external image references unchanged", async () => {
    const html = '<p>Draft</p><img src="https://example.com/image.png">';
    expect(await captureHtmlAssets(html)).toBe(html);
    expect(srcToBlob).not.toHaveBeenCalled();
  });

  it("captures each blob source once and restores all references with fresh object URLs", async () => {
    const blob = new Blob(["image"], { type: "image/png" });
    vi.mocked(srcToBlob).mockResolvedValue(blob);
    vi.stubGlobal("URL", Object.assign(class extends URL {}, { createObjectURL: vi.fn(() => "blob:fresh") }));
    const captured = await captureHtmlAssets('<p><img src="blob:old" alt="Draft"></p><img src="blob:old">');
    expect(srcToBlob).toHaveBeenCalledOnce();
    const restored = restoreHtmlAssets(captured);
    expect(isRestoredImageSource("blob:old")).toBe(false);
    expect(isRestoredImageSource("blob:fresh")).toBe(true);
    expect(restored).toContain('src="blob:fresh"');
    expect(restored).not.toContain("blob:old");
    expect(restored).toContain('alt="Draft"');
  });
});
