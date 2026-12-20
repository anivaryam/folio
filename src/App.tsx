import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronRight, FileText, Files, Grid2X2, Images, Maximize2 } from "lucide-react";
import { WordToHtmlConverter } from "@/components/tools/WordToHtmlConverter";
import { ImageExtractorTool } from "@/components/tools/ImageExtractorTool";
import { ImageResizerWorkspace } from "@/components/tools/image-resizer/ImageResizerWorkspace";
import { useDraftState } from "@/hooks/use-draft-state";
import { readSettingsLink } from "@/lib/image-resizer/workflow";

const tools = [
  { id: "word", label: "Word to HTML", detail: "Document workspace", icon: FileText },
  { id: "extractor", label: "Image Extractor", detail: "Extract, group & combine", icon: Images },
  { id: "resizer", label: "Image Resizer", detail: "Resize, crop & export", icon: Maximize2 },
] as const;
type ToolId = typeof tools[number]["id"];
const isTool = (value: unknown): value is ToolId => tools.some(tool => tool.id === value);

export default function App() {
  const [active, setActive] = useDraftState<ToolId>("app.active", "word", isTool);
  const [visited, setVisited] = useState(() => new Set<ToolId>([active]));
  const [incomingFiles, setIncomingFiles] = useState<File[] | undefined>();
  const heading = useRef<HTMLHeadingElement>(null);
  const shouldFocus = useRef(false);

  const activate = useCallback((tool: ToolId, focus = true) => {
    shouldFocus.current = focus;
    setVisited(previous => new Set([...previous, tool]));
    setActive(tool);
  }, [setActive]);

  useEffect(() => {
    document.title = `${tools.find(tool => tool.id === active)!.label} — Folio`;
    if (shouldFocus.current) heading.current?.focus({ preventScroll: true });
    shouldFocus.current = false;
  }, [active]);

  useEffect(() => {
    function sharedSettings() {
      if (readSettingsLink(window.location.hash)) activate("resizer", false);
    }
    sharedSettings();
    window.addEventListener("hashchange", sharedSettings);
    return () => window.removeEventListener("hashchange", sharedSettings);
  }, [activate]);

  useEffect(() => {
    function shortcuts(event: KeyboardEvent) {
      if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey ||
        document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      const index = ["Digit1", "Digit2", "Digit3"].indexOf(event.code);
      if (index < 0) return;
      event.preventDefault();
      activate(tools[index].id);
    }
    window.addEventListener("keydown", shortcuts);
    return () => window.removeEventListener("keydown", shortcuts);
  }, [activate]);

  const acceptIncoming = useCallback(() => setIncomingFiles(undefined), []);
  const transferImages = useCallback((files: File[]) => {
    setIncomingFiles(files);
    activate("resizer");
  }, [activate]);

  return (
    <div className="folio-app">
      <a className="skip-link" href="#workspace-main">Skip to workspace</a>
      <aside className="folio-sidebar" aria-label="Workspace navigation">
        <div className="folio-brand"><span className="folio-mark"><Files aria-hidden="true" /></span><span>folio<span className="brand-period">.</span></span></div>
        <p className="folio-tagline">Your content, in flow.</p>
        <p className="nav-label">Your tools</p>
        <nav className="folio-nav" aria-label="Tools">
          {tools.map((tool, index) => <button
            key={tool.id} className="nav-tool" type="button"
            aria-current={active === tool.id ? "page" : undefined}
            aria-controls={`workspace-${tool.id}`}
            title={`${tool.label} · Alt + Shift + ${index + 1}`}
            onClick={() => activate(tool.id)}
          ><tool.icon aria-hidden="true" /><span><strong>{tool.label}</strong><small>{tool.detail}</small></span><kbd aria-hidden="true">{index + 1}</kbd></button>)}
        </nav>
      </aside>
      <div className="folio-content">
        <header className="folio-topbar"><div className="folio-breadcrumb"><Grid2X2 aria-hidden="true" /><span>My workspace</span><ChevronRight aria-hidden="true" /><span>{tools.find(tool => tool.id === active)!.label}</span></div></header>
        <main id="workspace-main" className="workspace-main" tabIndex={-1}>
          <h1 className="sr-only" ref={heading} tabIndex={-1}>{tools.find(tool => tool.id === active)!.label}</h1>
          {/* A visited tool stays mounted. Its DOM editing history, selection,
              queued files and in-flight work belong to that tool, not the nav. */}
          <section id="workspace-word" aria-label="Word to HTML workspace" hidden={active !== "word"}>
            {visited.has("word") && <WordToHtmlConverter active={active === "word"} />}
          </section>
          <section id="workspace-extractor" aria-label="Image Extractor workspace" hidden={active !== "extractor"}>
            {visited.has("extractor") && <ImageExtractorTool onSendToResizer={transferImages} />}
          </section>
          <section id="workspace-resizer" aria-label="Image Resizer workspace" hidden={active !== "resizer"}>
            {visited.has("resizer") && <ImageResizerWorkspace active={active === "resizer"} incomingFiles={incomingFiles} onIncomingHandled={acceptIncoming} />}
          </section>
        </main>
      </div>
    </div>
  );
}
