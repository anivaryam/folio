import { describe, expect, it, vi } from "vitest";
import { Blob as NativeBlob } from "node:buffer";
import { flushDrafts, hydrateDrafts, readDraft, saveDraft } from "./drafts";
import { toast } from "@/hooks/use-toast";
import * as htmlAssets from "./html-assets";

vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn() }));

describe("device-local workspace drafts", () => {
  it("hydrates false, zero, and empty strings without replacing them with defaults", async () => {
    await Promise.all([saveDraft("test.bool", false), saveDraft("test.number", 0), saveDraft("test.string", "")]);
    await hydrateDrafts();
    expect(readDraft("test.bool", true)).toBe(false);
    expect(readDraft("test.number", 100)).toBe(0);
    expect(readDraft("test.string", "default")).toBe("");
  });

  it("keeps the latest write and stores actual binary data without JSON", async () => {
    await Promise.all([saveDraft("test.latest", "old"), saveDraft("test.latest", "new"), saveDraft("test.latest", "final")]);
    const blob = new NativeBlob(["real binary draft"], { type: "image/png" });
    await saveDraft("test.binary", blob);
    await flushDrafts();
    await hydrateDrafts();
    expect(readDraft("test.latest", "")).toBe("final");
    const restored = readDraft("test.binary", null, (value): value is NativeBlob => value instanceof NativeBlob);
    expect(restored).toBeInstanceOf(NativeBlob);
    expect(await restored!.text()).toBe("real binary draft");
  });

  it("falls back safely for malformed saved values and invalid tool names", async () => {
    await Promise.all([saveDraft("test.settings", { enabled: "not a boolean" }), saveDraft("test.tool", "__proto__")]);
    await hydrateDrafts();
    expect(readDraft("test.settings", { enabled: true })).toEqual({ enabled: true });
    expect(readDraft("test.tool", "word", (value): value is string => ["word", "extractor", "resizer"].includes(String(value)))).toBe("word");
  });

  it.each(["A newer edit", ""])("keeps a newer edit or Clear when an old image capture finishes late: %j", async latest => {
    let finish!: (value: string) => void;
    const capture = vi.spyOn(htmlAssets, "captureHtmlAssets").mockImplementation(html =>
      html.includes("blob:") ? new Promise<string>(resolve => { finish = resolve; }) : Promise.resolve(html));
    try {
      const older = saveDraft("word.html", '<img src="blob:slow">');
      await saveDraft("word.html", latest);
      finish("<p>Older captured draft</p>");
      await older;
      await hydrateDrafts();
      expect(readDraft("word.html", "fallback")).toBe(latest);
    } finally { capture.mockRestore(); }
  });

  it("reports failed storage once while permitting further session edits", async () => {
    const transaction = vi.spyOn(IDBDatabase.prototype, "transaction").mockImplementation(() => {
      throw new DOMException("Full", "QuotaExceededError");
    });
    try {
      await saveDraft("test.failure", "one");
      await saveDraft("test.failure", "two");
      expect(toast).toHaveBeenCalledOnce();
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Progress is kept for this session only" }));
    } finally { transaction.mockRestore(); }
  });
});
