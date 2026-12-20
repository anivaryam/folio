import { useEffect, useRef, useState } from "react";
import DOMPurify from "dompurify";
import { useToast } from "@/hooks/use-toast";
import { Checkbox } from "@/components/ui/checkbox";
import { ArrowLeft, ArrowUpRight, Download, FolderOpen, GitMerge, Images, Layers2, Scissors, ShieldCheck, X } from "lucide-react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ToolAction } from "./ToolAction";
import { ToolHelp } from "./ToolHelp";
import { extractImages, downloadImage, type ExtractedImage } from "@/lib/image-extractor/extractor";
import { groupImages, type ImageGroup } from "@/lib/image-extractor/grouping";
import { ImageCombinerModal } from "./ImageCombinerModal";
import { ImageExtractorZipDrop } from "./ImageExtractorZipDrop";
import { readDraft, saveDraft } from "@/lib/workspace/drafts";

const ENABLE_ZIP_UPLOAD = true;

// Pasted and zip markup is written into the live editor, where inline handlers
// would run in this origin. A separate instance keeps the blob: image URLs that
// loadZipAsHtml creates (the default URI allowlist drops them) without changing
// the shared DOMPurify instance that other tools use.
const inputPurifier = DOMPurify();
inputPurifier.addHook("uponSanitizeAttribute", (node, data) => {
  if (node.nodeName === "IMG" && data.attrName === "src" && /^blob:/i.test(data.attrValue)) {
    data.forceKeepAttr = true;
  }
});

interface ExtractorDraft {
  html: string;
  images: Record<string, ExtractedImage>;
  groups: ImageGroup[];
  selected: string[];
}

function isExtractorDraft(value: unknown): value is ExtractorDraft {
  if (!value || typeof value !== "object") return false;
  const draft = value as ExtractorDraft;
  return typeof draft.html === "string" && !!draft.images && typeof draft.images === "object" &&
    Object.values(draft.images).every(image => image && typeof image.id === "string" &&
      typeof image.src === "string" && typeof image.alt === "string" && typeof image.filename === "string" &&
      (image.blob === null || image.blob instanceof Blob)) &&
    Array.isArray(draft.groups) && draft.groups.every(group => group && typeof group.id === "string" &&
      typeof group.label === "string" && ["grid", "horizontal", "vertical"].includes(group.layoutHint) &&
      Array.isArray(group.imageIds) && group.imageIds.every(id => typeof id === "string")) &&
    Array.isArray(draft.selected) && draft.selected.every(id => typeof id === "string");
}

function restoreExtractorDraft(): ExtractorDraft {
  const draft = readDraft<ExtractorDraft>("extractor.draft", { html: "", images: {}, groups: [], selected: [] }, isExtractorDraft);
  const replacements = new Map<string, string>();
  const images = Object.fromEntries(Object.entries(draft.images).map(([id, image]) => {
    if (!image.blob || !image.src.startsWith("blob:")) return [id, image];
    if (!replacements.has(image.src)) replacements.set(image.src, URL.createObjectURL(image.blob));
    return [id, { ...image, src: replacements.get(image.src)! }];
  }));
  if (!replacements.size) return draft;
  const doc = new DOMParser().parseFromString(draft.html, "text/html");
  doc.querySelectorAll("img").forEach(image => {
    const replacement = replacements.get(image.getAttribute("src") || "");
    if (replacement) image.setAttribute("src", replacement);
  });
  return { ...draft, html: doc.body.innerHTML, images };
}

export function ImageExtractorTool({ onSendToResizer }: { onSendToResizer?: (files: File[]) => void }) {
  const { toast } = useToast();
  const [restored] = useState(restoreExtractorDraft);
  const inputAreaRef = useRef<HTMLDivElement>(null);
  const importAreaRef = useRef<HTMLDivElement>(null);
  const importToggleRef = useRef<HTMLButtonElement>(null);
  const [inputHtml, setInputHtml] = useState(restored.html);
  const [images, setImages] = useState<Record<string, ExtractedImage>>(restored.images);
  const [groups, setGroups] = useState<ImageGroup[]>(restored.groups);
  const [loading, setLoading] = useState(false);
  const [zipOpen, setZipOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set(restored.selected));
  const [combineOpenGroupId, setCombineOpenGroupId] = useState<string | null>(null);
  const draggedImageId = useRef<string | null>(null);
  const processedHtml = useRef(restored.html);

  useEffect(() => {
    if (processedHtml.current !== inputHtml) return;
    void saveDraft("extractor.draft", { html: inputHtml, images, groups, selected: [...selectedIds] } satisfies ExtractorDraft);
  }, [inputHtml, images, groups, selectedIds]);

  useEffect(() => {
    const el = inputAreaRef.current;
    if (!el) return;
    const onPaste = (e: ClipboardEvent) => {
      const target = e.currentTarget as HTMLDivElement;
      const html = e.clipboardData?.getData("text/html");
      if (html) {
        e.preventDefault();
        target.innerHTML = inputPurifier.sanitize(html);
        setInputHtml(target.innerHTML);
        return;
      }
      const text = e.clipboardData?.getData("text/plain");
      if (text) {
        e.preventDefault();
        target.innerHTML = inputPurifier.sanitize(text);
        setInputHtml(target.innerHTML);
        return;
      }
      setTimeout(() => {
        const content = target.innerHTML;
        if (content.trim()) setInputHtml(content);
      }, 100);
    };
    const onInput = () => setInputHtml(el.innerHTML);
    el.addEventListener("paste", onPaste);
    el.addEventListener("input", onInput);
    return () => {
      el.removeEventListener("paste", onPaste);
      el.removeEventListener("input", onInput);
    };
  }, []);

  // Extract + group on inputHtml change (debounced) — using v2 separator algorithm.
  useEffect(() => {
    if (processedHtml.current === inputHtml) return;
    if (!inputHtml.trim()) {
      processedHtml.current = inputHtml;
      setImages({});
      setGroups([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const extracted = await extractImages(inputHtml);
        if (cancelled) return;
        const byId: Record<string, ExtractedImage> = {};
        for (const e of extracted) byId[e.id] = e;
        setImages(byId);
        const parser = new DOMParser();
        const sourceDoc = parser.parseFromString(inputHtml, "text/html");
        const newGroups = groupImages(extracted, sourceDoc);
        processedHtml.current = inputHtml;
        setGroups(newGroups);
        toast({
          title: `Extracted ${extracted.length} image${extracted.length === 1 ? "" : "s"}`,
          description: `Grouped into ${newGroups.length} group${newGroups.length === 1 ? "" : "s"}.`,
        });
      } catch (e) {
        if (cancelled) return;
        processedHtml.current = inputHtml;
        setImages({});
        setGroups([]);
        toast({
          title: "Extraction failed",
          description: e instanceof Error ? e.message : String(e),
          variant: "destructive",
        });
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [inputHtml, toast]);

  useEffect(() => {
    const el = inputAreaRef.current;
    if (el && el.innerHTML !== inputHtml) {
      el.innerHTML = inputPurifier.sanitize(inputHtml);
    }
  }, [inputHtml]);

  const clearAll = () => {
    if (inputAreaRef.current) inputAreaRef.current.innerHTML = "";
    setInputHtml("");
    setImages({});
    setGroups([]);
    setSelectedIds(new Set());
  };

  // Per-image original download (no transforms).
  const downloadOriginal = (img: ExtractedImage) => {
    if (!img.blob) {
      toast({ title: "Cannot download", description: img.fetchError ?? "No image data", variant: "destructive" });
      return;
    }
    downloadImage(img.blob, img.filename);
  };

  // Drag-drop between groups (preserved from v1, with v1 fix for empty groups).
  const onDragStart = (e: React.DragEvent, imgId: string) => {
    draggedImageId.current = imgId;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", imgId);
  };

  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  };

  const onDropGroup = (e: React.DragEvent, targetGroupId: string) => {
    e.preventDefault();
    const imgId = e.dataTransfer.getData("text/plain") || draggedImageId.current;
    if (!imgId) return;
    let sourceGroupId: string | null = null;
    for (const g of groups) {
      if (g.imageIds.includes(imgId)) {
        sourceGroupId = g.id;
        break;
      }
    }
    if (!sourceGroupId || sourceGroupId === targetGroupId) return;
    setGroups((prev) =>
      prev.flatMap((g) => {
        if (g.id === sourceGroupId) {
          const next = { ...g, imageIds: g.imageIds.filter((id) => id !== imgId) };
          return next.imageIds.length === 0 ? [] : [next];
        }
        if (g.id === targetGroupId) {
          return [{ ...g, imageIds: [...g.imageIds, imgId] }];
        }
        return [g];
      }),
    );
    draggedImageId.current = null;
  };

  const toggleSelected = (imgId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(imgId)) next.delete(imgId);
      else next.add(imgId);
      return next;
    });
  };

  const splitSelected = (sourceGroupId: string) => {
    const source = groups.find((g) => g.id === sourceGroupId);
    if (!source) {
      toast({ title: "Split failed", description: "Source group not found.", variant: "destructive" });
      return;
    }
    const toSplit = source.imageIds.filter((id) => selectedIds.has(id));
    if (toSplit.length === 0) {
      toast({ title: "Split failed", description: "No selected images in this group.", variant: "destructive" });
      return;
    }
    const remaining = source.imageIds.filter((id) => !toSplit.includes(id));
    const newGroup: ImageGroup = {
      id: `g${Date.now()}`,
      label: `Group ${groups.length + 1}`,
      imageIds: toSplit,
      layoutHint: "horizontal",
    };
    setGroups((prev) => {
      const updated = prev
        .map((g) => (g.id === sourceGroupId ? { ...g, imageIds: remaining } : g))
        .filter((g) => g.imageIds.length > 0);
      return [...updated, newGroup];
    });
    setSelectedIds(new Set());
    toast({
      title: `Split into ${newGroup.label}`,
      description: `${toSplit.length} image(s) moved.`,
    });
  };

  const mergeInto = (sourceGroupId: string, targetGroupId: string) => {
    if (sourceGroupId === targetGroupId) return;
    const source = groups.find((g) => g.id === sourceGroupId);
    if (!source) return;
    setGroups((prev) =>
      prev.flatMap((g) => {
        if (g.id === targetGroupId) {
          return [{ ...g, imageIds: [...g.imageIds, ...source.imageIds] }];
        }
        if (g.id === sourceGroupId) return [];
        return [g];
      }),
    );
  };

  // Compute the images for the open Combine modal (lazily).
  const combineGroup = combineOpenGroupId
    ? groups.find((g) => g.id === combineOpenGroupId) ?? null
    : null;
  const combineImages = combineGroup
    ? combineGroup.imageIds.map((id) => images[id]).filter((i): i is ExtractedImage => !!i)
    : [];
  const selectedCount = Object.keys(images).filter(id => selectedIds.has(id)).length;
  const selectedImages = Object.values(images).filter(image => selectedIds.has(image.id) && image.blob);

  return (
    <TooltipProvider delayDuration={250}>
    <div className="image-tool extractor-workspace">
      <div className="extractor-grid">
      {/* LEFT: paste area */}
      <section className="tool-panel extractor-source" aria-label="Image source">
        <div className="tool-toolbar" role="group" aria-label="Image source toolbar">
          <h2>{zipOpen ? "Import" : "Source"}</h2>
          <div className="tool-toolbar-actions">
            {ENABLE_ZIP_UPLOAD && <ToolAction ref={importToggleRef} title={zipOpen ? "Back to source" : "Import Google Docs ZIP"} aria-expanded={zipOpen} aria-controls="extractor-zip" onClick={() => setZipOpen(previous => !previous)}>
              {zipOpen ? <ArrowLeft aria-hidden="true" /> : <FolderOpen aria-hidden="true" />}
            </ToolAction>}
            <ToolAction title="Clear" aria-label="Clear source" disabled={!inputHtml} onClick={clearAll}><X aria-hidden="true" /></ToolAction>
          </div>
        </div>
        <div className="tool-panel-body">
          {/* Keep the importer and editor mounted while showing one surface. */}
          {ENABLE_ZIP_UPLOAD && <div ref={importAreaRef} id="extractor-zip" className="tool-import" hidden={!zipOpen} onChangeCapture={() => {
            // Move focus before the importer disables its file input, not after
            // asynchronous loading when the user may already be in another tool.
            if (importAreaRef.current?.contains(document.activeElement)) importToggleRef.current?.focus();
          }}>
            <ImageExtractorZipDrop onHtmlLoaded={html => {
              setInputHtml(html);
              if (html) {
                setZipOpen(false);
              }
            }} />
          </div>}
          <div
            ref={inputAreaRef}
            contentEditable
            role="textbox"
            aria-label="Image source content"
            aria-multiline="true"
            data-lenis-prevent
            data-placeholder="Paste a document with images…"
            hidden={zipOpen}
            className="input-editable"
            style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}
          />
        </div>
        <div className="tool-footer">
          <span role="status">{loading ? "Extracting…" : <><ShieldCheck aria-hidden="true" />On-device</>}</span>
          <ToolHelp title="Image Extractor">
            <p>Paste content from Word or Google Docs. Use the folder icon to import a Google Docs Web Page (.zip) export.</p>
            <p>Select images to send them to Resizer. Drag images between groups, or use a group’s split, merge, and combine actions.</p>
            <p>Downloads keep the original image bytes and filenames. Everything is processed and saved on this device.</p>
          </ToolHelp>
        </div>
      </section>

      {/* RIGHT: extracted groups */}
      <section className="tool-panel" aria-label="Extracted images" aria-busy={loading}>
        <div className="tool-toolbar">
          <h2>Images</h2>
          <span className="tool-meta">
            {Object.keys(images).length} image{Object.keys(images).length === 1 ? "" : "s"} ·{" "}
            {groups.length} group{groups.length === 1 ? "" : "s"}
          </span>
        </div>
        <div className="extractor-results" data-lenis-prevent tabIndex={0} role="region" aria-label="Extracted image groups">
          {groups.length === 0 ? (
            <div className="tool-empty"><Images aria-hidden="true" /><p>No images yet</p></div>
          ) : (
            <div className="space-y-4">
              {groups.map((g, gIdx) => (
                <div
                  key={g.id}
                  onDragOver={onDragOver}
                  onDrop={(e) => onDropGroup(e, g.id)}
                  className="extracted-group"
                  role="group"
                  aria-label={`${g.label}, ${g.layoutHint} layout`}
                >
                  <div className="extracted-group-heading">
                    <span>{g.label}</span>
                    <div className="tool-toolbar-actions">
                        {g.imageIds.length > 1 && (
                          <ToolAction
                            title="Image Combiner"
                            onClick={() => setCombineOpenGroupId(g.id)}
                          >
                            <Layers2 aria-hidden="true" />
                          </ToolAction>
                        )}
                      {gIdx > 0 && (
                        <ToolAction
                          onClick={() => mergeInto(g.id, groups[gIdx - 1]!.id)}
                          title="Merge into previous group"
                        >
                          <GitMerge aria-hidden="true" />
                        </ToolAction>
                      )}
                      {g.imageIds.some((id) => selectedIds.has(id)) && g.imageIds.length > 1 && (
                        <ToolAction
                          title="Split selected"
                          onClick={() => splitSelected(g.id)}
                        >
                          <Scissors aria-hidden="true" />
                        </ToolAction>
                      )}
                    </div>
                  </div>

                  <div className="extracted-image-grid">
                    {g.imageIds.map((id) => {
                      const img = images[id];
                      if (!img) return null;
                      const isSelected = selectedIds.has(id);
                      return (
                        <div
                          key={id}
                          draggable
                          onDragStart={(e) => onDragStart(e, id)}
                          className={`relative group border rounded overflow-hidden bg-muted ${isSelected ? "border-primary ring-2 ring-primary/30" : "border-border/50"}`}
                        >
                          {img.blob ? (
                            <img
                              src={URL.createObjectURL(img.blob)}
                              alt={img.alt}
                              className="extracted-image"
                              onLoad={(e) => URL.revokeObjectURL((e.target as HTMLImageElement).src)}
                            />
                          ) : (
                            <div className="w-full h-24 flex items-center justify-center text-xs text-destructive">
                              {img.fetchError ?? "Failed"}
                            </div>
                          )}
                          <Checkbox
                            checked={isSelected}
                            onCheckedChange={() => toggleSelected(id)}
                            className="image-select absolute top-2 right-2 bg-background/90 backdrop-blur"
                            aria-label={`Select ${img.filename}`}
                          />
                          <ToolAction
                            onClick={() => downloadOriginal(img)}
                            className="image-download"
                            title="Download original"
                            aria-label={`Download original ${img.filename}`}
                          >
                            <Download aria-hidden="true" />
                          </ToolAction>
                          <span className="extracted-filename" title={img.filename}>
                            {img.filename}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="tool-footer">
          <span>{selectedCount} selected</span>
          {onSendToResizer && <ToolAction title="Send to Resizer" disabled={!selectedImages.length} onClick={() => {
            const files = selectedImages.map(image => new File([image.blob!], image.filename, { type: image.blob!.type }));
            onSendToResizer(files);
          }}><ArrowUpRight aria-hidden="true" /></ToolAction>}
        </div>
      </section>
      </div>

      {/* Image Combiner modal — mounts when a group's "Image Combiner" button is clicked. */}
      <ImageCombinerModal
        groupId={combineGroup?.id ?? ""}
        images={combineImages}
        open={!!combineOpenGroupId}
        onOpenChange={(o) => { if (!o) setCombineOpenGroupId(null); }}
      />

      {/* Layout fix: pasted images must render inline-by-default; color inherits theme. */}
      <style>{`
        .extractor-workspace .input-editable,
        .extractor-workspace .input-editable * {
          color: inherit !important;
        }
        .extractor-workspace .input-editable img,
        .extractor-workspace .input-editable table,
        .extractor-workspace .input-editable p {
          display: inline-block !important;
          vertical-align: middle;
          max-width: 100%;
        }
      `}</style>
    </div>
    </TooltipProvider>
  );
}
