import { srcToBlob } from "@/lib/image-extractor/extractor";

interface HtmlAssets {
  kind: "folio-html-assets-v1";
  html: string;
  assets: { source: string; blob: Blob }[];
}
const restoredSources = new Set<string>();
export const isRestoredImageSource = (source: string) => restoredSources.has(source);

/** Blob URLs expire with the document. Keep their bytes, not an expired URL. */
export async function captureHtmlAssets(html: string): Promise<string | HtmlAssets> {
  if (!html.includes("blob:")) return html;
  const doc = new DOMParser().parseFromString(html, "text/html");
  const sources = [...new Set([...doc.querySelectorAll("img")].map(image => image.getAttribute("src") || "")
    .filter(source => source.startsWith("blob:")))];
  if (!sources.length) return html;
  const assets = await Promise.all(sources.map(async source => ({ source, blob: await srcToBlob(source) })));
  return { kind: "folio-html-assets-v1", html, assets };
}

export function restoreHtmlAssets(value: unknown): unknown {
  if (!value || typeof value !== "object" || (value as HtmlAssets).kind !== "folio-html-assets-v1") return value;
  const record = value as HtmlAssets;
  if (typeof record.html !== "string" || !Array.isArray(record.assets) ||
    !record.assets.every(asset => asset && typeof asset.source === "string" && asset.blob instanceof Blob)) return undefined;
  const urls = new Map(record.assets.map(asset => {
    const url = URL.createObjectURL(asset.blob);
    restoredSources.add(url);
    return [asset.source, url];
  }));
  const doc = new DOMParser().parseFromString(record.html, "text/html");
  doc.querySelectorAll("img").forEach(image => {
    const replacement = urls.get(image.getAttribute("src") || "");
    if (replacement) image.setAttribute("src", replacement);
  });
  return doc.body.innerHTML;
}
