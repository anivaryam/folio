import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ImageExtractorTool } from "./ImageExtractorTool";
import { loadZipAsHtml } from "@/lib/image-extractor/load-zip";

const { toast } = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/hooks/use-toast", () => ({ toast, useToast: () => ({ toast }) }));
vi.mock("@/lib/image-extractor/load-zip", () => ({ loadZipAsHtml: vi.fn() }));

const HIT = "data-image-extractor-hit";
const PAYLOAD = `<img src="x" onerror="document.documentElement.setAttribute('${HIT}', '')">`;

beforeEach(() => {
  // jsdom has no object URLs; the Extracted panel previews each image blob with one.
  vi.stubGlobal("URL", Object.assign(class extends URL {}, { createObjectURL: () => "blob:preview", revokeObjectURL: () => {} }));
});

afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute(HIT);
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function editor(): HTMLElement {
  return document.querySelector('[contenteditable="true"]') as HTMLElement;
}

function paste(type: "text/html" | "text/plain", data: string) {
  fireEvent.paste(editor(), { clipboardData: { getData: (t: string) => (t === type ? data : "") } });
}

// jsdom never fetches images, so dispatch the error a browser fires for src="x".
function failImageLoads() {
  const images = editor().querySelectorAll("img");
  expect(images.length).toBeGreaterThan(0);
  images.forEach((image) => image.dispatchEvent(new Event("error")));
}

async function loadZip(html: string) {
  fireEvent.click(screen.getByRole("button", { name: "Import Google Docs ZIP" }));
  vi.mocked(loadZipAsHtml).mockResolvedValue(html);
  fireEvent.change(screen.getByLabelText("Upload Google Docs zip file"), {
    target: { files: [new File(["zip"], "document.zip")] },
  });
  await waitFor(() => expect(editor().querySelector("img")).not.toBeNull());
}

describe("ImageExtractorTool", () => {
  it("opens directly into the source and keeps it mounted while ZIP import is shown", () => {
    render(<ImageExtractorTool />);
    const source = screen.getByRole("textbox", { name: "Image source content" });
    const importer = screen.getByLabelText("Upload Google Docs zip file");
    expect(importer.closest("[hidden]")).not.toBeNull();
    paste("text/html", "<p>Keep this source.</p>");
    fireEvent.click(screen.getByRole("button", { name: "Import Google Docs ZIP", expanded: false }));
    expect(source.hasAttribute("hidden")).toBe(true);
    expect(importer.closest("[hidden]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Back to source", expanded: true }));
    expect(screen.getByRole("textbox", { name: "Image source content" })).toBe(source);
    expect(source.textContent).toBe("Keep this source.");
    expect(screen.getByLabelText("Upload Google Docs zip file")).toBe(importer);
  });

  it("returns keyboard focus to the import action after loading ZIP content", async () => {
    render(<ImageExtractorTool />);
    fireEvent.click(screen.getByRole("button", { name: "Import Google Docs ZIP" }));
    const importer = screen.getByLabelText("Upload Google Docs zip file");
    importer.focus();
    vi.mocked(loadZipAsHtml).mockResolvedValue("<p>Imported source.</p>");
    fireEvent.change(importer, { target: { files: [new File(["zip"], "document.zip")] } });
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Image source content" }).textContent).toBe("Imported source."));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Import Google Docs ZIP" }));
  });

  it("hands focus back before loading and never steals it on a late ZIP completion", async () => {
    let finish!: (html: string) => void;
    vi.mocked(loadZipAsHtml).mockReturnValue(new Promise(resolve => { finish = resolve; }));
    const view = render(<><button>Other tool</button><div><ImageExtractorTool /></div></>);
    fireEvent.click(screen.getByRole("button", { name: "Import Google Docs ZIP" }));
    const importer = screen.getByLabelText("Upload Google Docs zip file");
    importer.focus();
    fireEvent.change(importer, { target: { files: [new File(["zip"], "document.zip")] } });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Back to source" }));
    const other = screen.getByRole("button", { name: "Other tool" });
    other.focus();
    view.rerender(<><button>Other tool</button><div hidden><ImageExtractorTool /></div></>);
    await act(async () => finish("<p>Finished in the background.</p>"));
    expect(document.activeElement).toBe(other);
    expect(editor().textContent).toBe("Finished in the background.");
  });

  it("keeps named selection and handoff actions in the image workspace footer", async () => {
    const handoff = vi.fn();
    render(<ImageExtractorTool onSendToResizer={handoff} />);
    const send = screen.getByRole("button", { name: "Send to Resizer" }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    paste("text/html", '<img src="data:image/png;base64,iVBORw0KGgo=" alt="Desk shot">');
    fireEvent.click(await screen.findByRole("checkbox", { name: "Select Desk shot.png" }));
    expect(screen.getByText("1 selected")).toBeTruthy();
    expect(send.disabled).toBe(false);
    fireEvent.click(send);
    const files = handoff.mock.calls[0][0] as File[];
    expect(files).toHaveLength(1);
    expect(files[0].name).toBe("Desk shot.png");
    expect(files[0].type).toBe("image/png");
  });

  it("reveals help in a real dialog without nested action buttons", async () => {
    render(<ImageExtractorTool />);
    const help = screen.getByRole("button", { name: "Image Extractor help" });
    help.focus();
    fireEvent.click(help);
    const dialog = screen.getByRole("dialog", { name: "Image Extractor" });
    expect(dialog.textContent).toContain("Downloads keep the original image bytes");
    expect(document.querySelector("button button")).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(document.activeElement).toBe(help));
  });

  it.each(["text/html", "text/plain"] as const)("does not run inline handlers from pasted %s", (type) => {
    render(<ImageExtractorTool />);
    paste(type, `<p>Pasted</p>${PAYLOAD}`);
    expect(editor().textContent).toBe("Pasted");
    failImageLoads();
    expect(document.documentElement.hasAttribute(HIT)).toBe(false);
  });

  it("does not run inline handlers from zip HTML written into the editor", async () => {
    render(<ImageExtractorTool />);
    await loadZip(`<html><head></head><body><p>Zipped</p>${PAYLOAD}</body></html>`);
    failImageLoads();
    expect(document.documentElement.hasAttribute(HIT)).toBe(false);
  });

  it("keeps pasted images and their alt text for extraction", async () => {
    render(<ImageExtractorTool />);
    const png = "data:image/png;base64,iVBORw0KGgo=";
    const gif = "data:image/gif;base64,R0lGODlh";
    paste(
      "text/html",
      `<meta charset="utf-8"><b id="docs-internal-guid-1" style="font-weight:normal">` +
        `<p dir="ltr"><img src="${png}" width="10" height="10"></p>` +
        `<p dir="ltr"><span>Alt text: Red square</span></p>` +
        `<p><img src="${gif}" alt="Blue circle"></p></b>`,
    );

    const shown = Array.from(editor().querySelectorAll("img"), (image) => [image.getAttribute("src"), image.alt]);
    expect(shown).toEqual([[png, ""], [gif, "Blue circle"]]);
    expect(editor().textContent).toContain("Alt text: Red square");
    expect(await screen.findByText("Red square.png")).toBeTruthy();
    expect(screen.getByText("Blue circle.gif")).toBeTruthy();
    expect(screen.getByText("2 images ·", { exact: false })).toBeTruthy();
  });

  it.each(["attribute", "context"] as const)(
    "downloads the cleaned Unicode filename from %s alt text without extra underscores",
    async (source) => {
      render(<ImageExtractorTool />);
      const alt = "plant\u200b product — délicieux";
      const image = `<img src="data:image/png;base64,iVBORw0KGgo=" alt="${source === "attribute" ? alt : ""}">`;
      paste("text/html", source === "attribute" ? image : `<p>Alt text: ${alt}${image}</p>`);

      const filename = "plant product — délicieux.png";
      expect(await screen.findByText(filename)).toBeTruthy();
      let downloadedName: string | undefined;
      const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
        expect(this.isConnected).toBe(true);
        downloadedName = this.download;
      });

      vi.useFakeTimers();
      try {
        fireEvent.click(screen.getByTitle("Download original"));
        expect(click).toHaveBeenCalledOnce();
        expect(downloadedName).toBe(filename);
        expect(document.querySelector("a[download]")).toBeNull();
        vi.runOnlyPendingTimers();
      } finally {
        vi.useRealTimers();
        click.mockRestore();
      }
    },
  );

  it("keeps blob: image sources from the zip loader when the editor is re-read", async () => {
    const fetchImage = vi.fn(async () => new Response(new ArrayBuffer(4)));
    vi.stubGlobal("fetch", fetchImage);
    render(<ImageExtractorTool />);
    const src = "blob:http://localhost:3000/zip-image";
    await loadZip(`<html><head></head><body><p><img src="${src}" alt="Zip photo"></p></body></html>`);
    expect(editor().querySelector("img")?.getAttribute("src")).toBe(src);

    // Typing re-reads the editor DOM into state, so extraction then uses it.
    fireEvent.input(editor());
    expect(await screen.findByText("Zip photo.png")).toBeTruthy();
    expect(screen.queryByText("Missing src")).toBeNull();
    expect(fetchImage).toHaveBeenLastCalledWith(src, expect.objectContaining({ mode: "cors" }));
  });
});
