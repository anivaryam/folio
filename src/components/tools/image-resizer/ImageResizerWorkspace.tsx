import { useEffect, useRef, useState } from 'react';
import { Check, Download, Eye, Image as ImageIcon, Lock, Maximize2, Settings2, Upload, ShieldCheck, Link as LinkIcon, Unlock, Wand2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Dialog, DialogTrigger } from '@/components/ui/dialog';
import { ToolAction } from '../ToolAction';
import { ToolHelp } from '../ToolHelp';
import { toast } from '@/hooks/use-toast';
import { useCopyToClipboard } from '@/hooks/useCopyToClipboard';
import { useImageResizer } from '@/hooks/use-image-resizer';
import { useIsMobile } from '@/hooks/use-mobile';
import { downloadImage } from '@/lib/image-extractor/extractor';
import { COMMON_PRESETS, getPresets } from '@/lib/image-resizer/presets';
import { formatFileSize, MAX_DIMENSION, mimeToFormat } from '@/lib/image-resizer/resizer';
import {
  createResultsZip, createSampleImage, createSettingsLink, DEFAULT_SETTINGS,
  MAX_FILES, MAX_OUTPUTS, readSettingsLink, resolveDimensions, type ResizeSettings,
} from '@/lib/image-resizer/workflow';
import { ClientPresets } from './ClientPresets';
import { ImagePreview } from './ImagePreview';
import { SettingsPanel } from './SettingsPanel';
import { ResizeSelect } from './ResizeSelect';
import { useDraftState } from "@/hooks/use-draft-state";

export function ImageResizerWorkspace({ active = true, incomingFiles, onIncomingHandled }: {
  active?: boolean;
  incomingFiles?: File[];
  onIncomingHandled?: () => void;
}) {
  const [shared] = useState(() => readSettingsLink(window.location.hash));
  const [settings, setSettings] = useDraftState<ResizeSettings>("resizer.settings", shared ?? { ...DEFAULT_SETTINGS });
  const [autoSize, setAutoSize] = useDraftState("resizer.auto-size", !shared);
  const [targetMode, setTargetMode] = useDraftState<'pixels' | 'percent' | 'preset' | 'client'>("resizer.target-mode", shared?.sizing ?? 'pixels',
    (value): value is 'pixels' | 'percent' | 'preset' | 'client' => value === "pixels" || value === "percent" || value === "preset" || value === "client");
  const [presets, setPresets] = useState(getPresets);
  const [clientId, setClientId] = useDraftState("resizer.client", '');
  const [placementId, setPlacementId] = useDraftState("resizer.placement", '');
  const [commonId, setCommonId] = useDraftState("resizer.common-preset", COMMON_PRESETS[0].id);
  const [allPlacements, setAllPlacements] = useDraftState("resizer.all-placements", false);
  const [dragging, setDragging] = useState(false);
  const [savingZip, setSavingZip] = useState(false);
  const [makingDemo, setMakingDemo] = useState(false);
  const [sizeOpen, setSizeOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [view, setView] = useDraftState<'preview' | 'result'>("resizer.view", 'preview',
    (value): value is "preview" | "result" => value === "preview" || value === "result");
  const isCompact = useIsMobile(1024);
  const sizePanelOpen = !isCompact || sizeOpen;
  const exportPanelOpen = exportOpen;
  useEffect(() => { if (isCompact) setExportOpen(false); }, [isCompact]);
  const input = useRef<HTMLInputElement>(null);
  const workspaceScroll = useRef<HTMLDivElement>(null);
  const { copy, copied } = useCopyToClipboard({ successMessage: 'Settings link copied. No images or filenames are included.' });

  const client = presets.find(item => item.id === clientId) ?? presets[0];
  const placement = client?.placements.find(item => item.id === placementId) ?? client?.placements[0];
  const effectiveSettings = targetMode === 'client' && placement
    ? { ...settings, sizing: 'pixels' as const, lockAspect: false, width: placement.width, height: placement.height }
    : settings;
  const placements = targetMode === 'client'
    ? (allPlacements ? client?.placements : placement ? [placement] : undefined)
    : undefined;
  const tool = useImageResizer(effectiveSettings, placements, images => {
    showPreview();
    const first = images[0];
    if (autoSize && first) {
      const scale = Math.min(1, MAX_DIMENSION / first.width, MAX_DIMENSION / first.height);
      setSettings(current => ({ ...current, width: Math.max(1, Math.round(first.width * scale)), height: Math.max(1, Math.round(first.height * scale)) }));
    }
  });
  const { loadFiles } = tool;
  const receivedFiles = useRef<File[]>();
  useEffect(() => {
    if (!incomingFiles || receivedFiles.current === incomingFiles) return;
    receivedFiles.current = incomingFiles;
    void loadFiles(incomingFiles, true);
    onIncomingHandled?.();
  }, [incomingFiles, loadFiles, onIncomingHandled]);
  const primary = tool.images[0];
  const firstResult = tool.results[0];
  const firstResultBlob = firstResult?.blob;
  const activeView = view === 'result' && !firstResult ? 'preview' : view;
  const previewFormat = effectiveSettings.format === 'original'
    ? mimeToFormat(primary?.file.type ?? 'image/png') : effectiveSettings.format;
  const previewBackground = settings.mode === 'fit' && settings.background !== 'transparent'
    ? settings.background : previewFormat === 'jpeg' ? '#ffffff' : 'transparent';
  const busy = tool.processing || tool.loading || savingZip || makingDemo;
  const exportKey = JSON.stringify([effectiveSettings, tool.images.map(image => image.id), placements]);
  const latestExportKey = useRef(exportKey);
  latestExportKey.current = exportKey;
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; latestExportKey.current = ''; };
  }, []);

  useEffect(() => {
    if (firstResultBlob) {
      setView('result');
      if (workspaceScroll.current) workspaceScroll.current.scrollTop = 0;
    }
  }, [firstResultBlob, setView]);

  useEffect(() => {
    function applySharedSettings() {
      const next = readSettingsLink(window.location.hash);
      if (next) {
        setSettings(next);
        setTargetMode(next.sizing);
        setAutoSize(false);
      }
    }
    applySharedSettings();
    window.addEventListener('hashchange', applySharedSettings);
    return () => window.removeEventListener('hashchange', applySharedSettings);
  }, [setAutoSize, setSettings, setTargetMode]);

  useEffect(() => {
    if (!active || presetsOpen) return;
    function paste(event: ClipboardEvent) {
      if (busy) return;
      const files = Array.from(event.clipboardData?.items ?? [])
        .filter(item => item.type.startsWith('image/'))
        .map(item => item.getAsFile()).filter((file): file is File => !!file);
      if (files.length) {
        event.preventDefault();
        void loadFiles(files);
      }
    }
    document.addEventListener('paste', paste);
    return () => document.removeEventListener('paste', paste);
  }, [active, busy, loadFiles, presetsOpen]);

  function showPreview() {
    setView('preview');
    if (workspaceScroll.current) workspaceScroll.current.scrollTop = 0;
  }

  function update(patch: Partial<ResizeSettings>) {
    showPreview();
    setAutoSize(false);
    setSettings(current => ({ ...current, ...patch }));
  }

  function changeDimension(side: 'width' | 'height', value: number) {
    const patch: Partial<ResizeSettings> = { [side]: value };
    if (settings.lockAspect && primary && value > 0) {
      if (side === 'width') patch.height = Math.max(1, Math.round(value * primary.height / primary.width));
      else patch.width = Math.max(1, Math.round(value * primary.width / primary.height));
    }
    update(patch);
  }

  let dimensions: { width: number; height: number } | undefined;
  let validationError = '';
  try {
    dimensions = resolveDimensions(primary ?? { width: settings.width, height: settings.height }, effectiveSettings);
    if (targetMode === 'client' && !placement) throw new Error('Add a client placement or choose Quick Resize.');
    if (!Number.isInteger(settings.maxKB) || settings.maxKB < 0 || settings.maxKB > 20480) throw new Error('Maximum file size must be a whole number from 1 to 20,480 KB, or empty.');
    if (tool.images.length * (placements?.length || 1) > MAX_OUTPUTS) throw new Error(`Choose fewer placements or images (up to ${MAX_OUTPUTS} outputs per batch).`);
  } catch (error) {
    validationError = error instanceof Error ? error.message : 'Check your dimensions.';
    dimensions = undefined;
  }
  // Cover can move only along overflowing axes. Batch controls stay available
  // because another image/placement can have the opposite aspect ratio.
  const multipleOutputs = tool.images.length > 1 || (placements?.length ?? 0) > 1;
  const cropRatioDifference = primary && dimensions
    ? primary.width * dimensions.height - primary.height * dimensions.width : 0;
  const canCropX = !!primary && !!dimensions && (multipleOutputs || cropRatioDifference > 0);
  const canCropY = !!primary && !!dimensions && (multipleOutputs || cropRatioDifference < 0);
  const shownDimensions = activeView === 'result' && firstResult ? firstResult : dimensions;

  async function downloadZip() {
    const key = exportKey;
    setSavingZip(true);
    try {
      const blob = await createResultsZip(tool.results);
      if (mounted.current && key === latestExportKey.current) downloadImage(blob, 'resized-images.zip');
    } catch (error) {
      toast({ title: 'Could not create ZIP', description: error instanceof Error ? error.message : 'Please try again.', variant: 'destructive' });
    } finally {
      if (mounted.current) setSavingZip(false);
    }
  }

  async function tryDemo() {
    setMakingDemo(true);
    try {
      const sample = await createSampleImage();
      if (mounted.current) await loadFiles([sample]);
    } catch (error) {
      toast({ title: 'Could not load sample', description: error instanceof Error ? error.message : 'Please choose your own image.', variant: 'destructive' });
    } finally {
      if (mounted.current) setMakingDemo(false);
    }
  }

  const sizeControls = (
    <fieldset disabled={busy} className="grid min-w-0 gap-3">
      <legend className="sr-only">Size and preset options</legend>
      <ResizeSelect id="resize-for" label="Resize for" value={targetMode} disabled={busy} active={active} options={[
        { value: 'pixels', label: 'Quick resize' },
        { value: 'percent', label: 'Percentage' },
        { value: 'preset', label: 'Popular sizes' },
        { value: 'client', label: 'Client presets' },
      ]} onValueChange={value => {
          const mode = value as typeof targetMode;
          setTargetMode(mode);
          const common = COMMON_PRESETS.find(item => item.id === commonId) ?? COMMON_PRESETS[0];
          update(mode === 'preset'
            ? { sizing: 'pixels', width: common.width, height: common.height, lockAspect: false }
            : { sizing: mode === 'percent' ? 'percent' : 'pixels' });
      }} />
      {targetMode === 'pixels' && (
        <>
          <div className="resize-dimensions">
            <div className="space-y-1"><Label htmlFor="resize-width">Width (px)</Label><Input id="resize-width" className="h-9" type="number" min={1} max={10000} step={1} value={settings.width || ''} onChange={event => changeDimension('width', Number(event.target.value))} /></div>
            <div className="space-y-1"><Label htmlFor="resize-height">Height (px)</Label><Input id="resize-height" className="h-9" type="number" min={1} max={10000} step={1} value={settings.height || ''} onChange={event => changeDimension('height', Number(event.target.value))} /></div>
            <ToolAction title="Lock aspect ratio" aria-pressed={settings.lockAspect} onClick={() => update({ lockAspect: !settings.lockAspect })}>
              {settings.lockAspect ? <Lock aria-hidden="true" /> : <Unlock aria-hidden="true" />}
            </ToolAction>
          </div>
        </>
      )}
      {targetMode === 'percent' && (
        <div className="space-y-1"><Label htmlFor="resize-percent">Scale (%)</Label><Input id="resize-percent" className="h-9" type="number" min={1} max={400} value={settings.percent || ''} onChange={event => update({ percent: Number(event.target.value) })} /></div>
      )}
      {targetMode === 'preset' && (
        <ResizeSelect id="common-size" label="Popular size" value={commonId} disabled={busy} active={active}
          options={COMMON_PRESETS.map(common => ({ value: common.id, label: common.name, detail: `${common.width} × ${common.height} px` }))}
          onValueChange={value => {
            const common = COMMON_PRESETS.find(item => item.id === value)!;
            setCommonId(common.id);
            update({ width: common.width, height: common.height });
          }} />
      )}
      {targetMode === 'client' && (
        <div className="space-y-4">
          <div className="grid gap-3">
            <ResizeSelect id="resize-client" label="Client" disabled={busy || !presets.length} active={active} value={client?.id ?? ''}
              placeholder="No clients yet" options={presets.map(item => ({ value: item.id, label: item.name }))}
              onValueChange={value => { showPreview(); setClientId(value); setPlacementId(''); }} />
            <ResizeSelect id="resize-placement" label="Placement" disabled={busy || !client?.placements.length} active={active} value={placement?.id ?? ''}
              placeholder="No placements yet" options={client?.placements.map(item => ({ value: item.id, label: item.name, detail: `${item.width} × ${item.height} px` })) ?? []}
              onValueChange={value => { showPreview(); setPlacementId(value); }} />
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-primary" checked={allPlacements} onChange={event => { showPreview(); setAllPlacements(event.target.checked); }} /> Generate every placement for this client</label>
          <DialogTrigger asChild>
            <Button type="button" variant="outline" size="sm" disabled={busy} className="resize-manage-presets" aria-label="Manage client presets">
              <Settings2 aria-hidden="true" />Manage client presets
            </Button>
          </DialogTrigger>
        </div>
      )}
      <ResizeSelect id="resize-format" label="Format" accessibleLabel="Output format" value={settings.format} disabled={busy} active={active}
        options={[{ value: 'original', label: 'Original' }, { value: 'jpeg', label: 'JPG' }, { value: 'png', label: 'PNG' }, { value: 'webp', label: 'WebP' }]}
        onValueChange={value => update({ format: value as ResizeSettings['format'] })} />
      {dimensions && primary && (
        <p className="text-sm text-muted-foreground">
          <strong className="text-foreground">{dimensions.width} × {dimensions.height} px</strong>
          {primary.width === dimensions.width && primary.height === dimensions.height ? ' · unchanged' : ''}
        </p>
      )}
      {dimensions && primary && (dimensions.width > primary.width || dimensions.height > primary.height) && <p className="text-xs text-amber-700 dark:text-amber-400">Upscaling may soften detail.</p>}
    </fieldset>
  );

  const exportControls = (
    <fieldset disabled={busy} className="grid min-w-0 gap-3">
      <legend className="sr-only">Crop and export options</legend>
      <section aria-labelledby="framing-heading" className="grid gap-2">
        <h3 id="framing-heading" className="text-sm font-semibold">Framing</h3>
        <ResizeSelect id="resize-mode" label="How to fit the image" value={settings.mode} disabled={busy} active={active} options={[
          { value: 'fill', label: 'Fill', detail: 'Crop to size' },
          { value: 'fit', label: 'Fit', detail: 'Keep everything, add padding' },
          { value: 'exact', label: 'Stretch', detail: 'May distort proportions' },
        ]} onValueChange={value => update({ mode: value as ResizeSettings['mode'] })} />
        {settings.mode === 'fill' && (
          <div className="grid gap-2">
            <div className="grid gap-1"><Label htmlFor="crop-x">Horizontal crop position ({Math.round(settings.cropX * 100)}%)</Label><input id="crop-x" type="range" min={0} max={100} disabled={!canCropX} aria-describedby="crop-feedback" value={Math.round(settings.cropX * 100)} onChange={event => update({ cropX: Number(event.target.value) / 100 })} className="h-4 w-full accent-primary disabled:opacity-40" /></div>
            <div className="grid gap-1"><Label htmlFor="crop-y">Vertical crop position ({Math.round(settings.cropY * 100)}%)</Label><input id="crop-y" type="range" min={0} max={100} disabled={!canCropY} aria-describedby="crop-feedback" value={Math.round(settings.cropY * 100)} onChange={event => update({ cropY: Number(event.target.value) / 100 })} className="h-4 w-full accent-primary disabled:opacity-40" /></div>
            <p id="crop-feedback" className="text-xs text-muted-foreground">
              {!primary ? 'Choose an image to position.'
                : multipleOutputs ? 'Crop axes vary across outputs.'
                : !canCropX && !canCropY ? 'Same ratio: no crop to move.'
                : canCropX ? 'Horizontal crop only.'
                : 'Vertical crop only.'}
            </p>
          </div>
        )}
        {settings.mode === 'fit' && (
          <div className="flex flex-wrap items-center gap-2">
            <Label htmlFor="fit-background">Padding color</Label><Input id="fit-background" type="color" className="h-9 w-16" value={settings.background === 'transparent' ? '#ffffff' : settings.background} onChange={event => update({ background: event.target.value })} />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-primary" checked={settings.background === 'transparent'} onChange={event => update({ background: event.target.checked ? 'transparent' : '#ffffff' })} /> Transparent padding (PNG/WebP)</label>
          </div>
        )}
      </section>
      <section aria-labelledby="export-heading" className="grid gap-2 border-t pt-3">
        <h3 id="export-heading" className="text-sm font-semibold">Export</h3>
        <div className="grid gap-1">
          <Label htmlFor="resize-quality">Quality ceiling ({settings.quality}%)</Label>
          <input id="resize-quality" type="range" min={10} max={100} step={5} value={settings.quality} disabled={settings.format === 'png' || (settings.format === 'original' && !!primary && tool.images.every(image => image.file.type === 'image/png'))} onChange={event => update({ quality: Number(event.target.value) })} className="h-4 w-full accent-primary" />
        </div>
        <div className="grid gap-1"><Label htmlFor="resize-max-kb">Maximum file size (KB)</Label><Input id="resize-max-kb" className="h-9" type="number" min={1} max={20480} step={1} placeholder="Optional, e.g. 200" value={settings.maxKB || ''} onChange={event => update({ maxKB: Number(event.target.value) })} /></div>
      </section>
    </fieldset>
  );

  return (
    <TooltipProvider delayDuration={250}>
    <Dialog open={presetsOpen} onOpenChange={setPresetsOpen}>
    <div className="image-tool resizer-workspace">
      <div className="tool-panel resizer-inspector">
      <SettingsPanel label="Size" title="Size" open={sizePanelOpen} onOpenChange={setSizeOpen} className="resizer-size-panel">
        {sizeControls}
      </SettingsPanel>
      <SettingsPanel label="Crop and export" title="Crop & export" open={exportPanelOpen} onOpenChange={setExportOpen} className="resizer-export-panel">
        {exportControls}
      </SettingsPanel>
      </div>

      <section aria-label="Image workspace" className={`tool-panel ${dragging ? 'ring-2 ring-primary' : ''}`}
        onDragOver={event => { event.preventDefault(); if (!busy) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={event => {
          event.preventDefault(); setDragging(false);
          if (!busy) void loadFiles(Array.from(event.dataTransfer.files));
        }}>
        <div className="tool-toolbar" role="group" aria-label="Image toolbar">
          <div role="group" aria-label="Comparison output" className="tool-toolbar-actions">
            <ToolAction title="Live preview" aria-pressed={activeView === 'preview'} onClick={() => setView('preview')}><Eye aria-hidden="true" /></ToolAction>
            <ToolAction title="Result" aria-pressed={activeView === 'result'} disabled={!firstResult} onClick={() => setView('result')}><ImageIcon aria-hidden="true" /></ToolAction>
          </div>
            <div className="tool-toolbar-actions">
              <input ref={input} aria-label="Upload images" type="file" multiple accept="image/png,image/jpeg,image/webp" className="hidden" disabled={busy}
                onChange={event => { void loadFiles(Array.from(event.target.files ?? [])); event.target.value = ''; }} />
              <ToolAction title="Choose images" disabled={busy} onClick={() => input.current?.click()}><Upload aria-hidden="true" /></ToolAction>
              {!primary && <ToolAction title="Try a sample image" disabled={busy} onClick={() => void tryDemo()}><Wand2 aria-hidden="true" /></ToolAction>}
              {!!tool.images.length && <ToolAction title="Clear images" disabled={busy} onClick={tool.clear}><X aria-hidden="true" /></ToolAction>}
              <ToolAction title={copied ? 'Link copied' : 'Share settings'} disabled={busy || !!validationError} onClick={() => {
                try { void copy(createSettingsLink(window.location.href, effectiveSettings)); }
                catch (error) { toast({ title: 'Could not share settings', description: error instanceof Error ? error.message : 'Check your settings.', variant: 'destructive' }); }
              }}>{copied ? <Check aria-hidden="true" /> : <LinkIcon aria-hidden="true" />}</ToolAction>
              <ToolHelp title="Image Resizer">
                <p>Drop images or paste from your clipboard. PNG, JPG, WebP · up to {MAX_FILES} files · 20 MB each · 100 MB total.</p>
                <p>Images stay on your device. No uploads, signup, watermarks, or usage tracking.</p>
                <h3>Sizing</h3>
                <p>With the lock on, each image keeps its proportions within this size. No cropping or distortion. 50% halves both dimensions of each original image.</p>
                <p>Common sizes are starting points, not a guarantee of any platform’s current requirements. Client presets are saved only in this browser.</p>
                <h3>Export</h3>
                <p>Quality applies to JPG/WebP only. PNG is lossless; its quality cannot be lowered. JPG uses white for transparent pixels.</p>
                <p>1 KB = 1,024 bytes. The optional limit lowers JPG/WebP quality down to 10%, never dimensions. An unattainable limit reports an error.</p>
                <p>Downloads keep your uploaded filename, including spaces and Unicode. Converting format changes only its extension.</p>
                <p>To move a crop, unlock the aspect ratio and choose a different-shaped size. Batch alignment may affect only some images or placements.</p>
                <p>Share settings includes size and export options only—not images, filenames, or saved client names. Batch ZIP files use separate numbered size folders to avoid overwriting duplicate names.</p>
              </ToolHelp>
            </div>
        </div>

        <div ref={workspaceScroll} data-lenisignore role="region" aria-label="Image preview and results" tabIndex={0} className="resizer-preview-body">
          {primary ? (
            <section aria-label="Before and after comparison" className="grid grid-cols-2 items-start gap-3">
              <section aria-label="Original comparison" className="min-w-0 space-y-2">
                <h3 className="text-sm font-medium">Original</h3>
                <p className="text-xs text-muted-foreground">{primary.width} × {primary.height} px</p>
                <ImagePreview blob={primary.file} width={primary.width} height={primary.height} alt="Original image" background="transparent" maxWidth={1200} maxHeight="var(--image-preview-height)" />
                <p className="text-xs text-muted-foreground">{formatFileSize(primary.file.size)} · {primary.file.type.replace('image/', '').toUpperCase()}</p>
              </section>
              <section aria-label="Output comparison" className="min-w-0 space-y-2">
                <h3 className="text-sm font-medium">{activeView === 'result' ? 'Result' : 'Preview'}</h3>
                {shownDimensions ? <>
                  <p className="text-xs text-muted-foreground">{shownDimensions.width} × {shownDimensions.height} px</p>
                  <ImagePreview
                    blob={activeView === 'result' && firstResult ? firstResult.blob : primary.file}
                    width={shownDimensions.width} height={shownDimensions.height}
                    alt={activeView === 'result' ? 'Encoded result preview' : 'Crop preview'}
                    mode={activeView === 'preview' ? settings.mode : 'fit'}
                    cropX={settings.cropX} cropY={settings.cropY}
                    background={activeView === 'preview' ? previewBackground : 'transparent'}
                    maxWidth={1200} maxHeight="var(--image-preview-height)"
                  />
                  <p className="text-xs text-muted-foreground">{activeView === 'result' && firstResult
                    ? `${formatFileSize(firstResult.blob.size)} · ${firstResult.blob.type.replace('image/', '').toUpperCase()}`
                     : previewFormat.toUpperCase()}</p>
                </> : <p className="text-sm text-muted-foreground">Enter valid settings to see the preview.</p>}
              </section>
            </section>
          ) : (
            <div className="tool-empty resizer-empty">
              <Upload aria-hidden="true" />
              <p>Drop or paste images</p>
            </div>
          )}

          {validationError && <p className="text-sm text-destructive" role="alert">{validationError}</p>}
          {!!tool.errors.length && <ul role="alert" className="space-y-1 rounded-md border border-destructive/40 p-3 text-sm text-destructive">{tool.errors.map((error, index) => <li className="break-words" key={index}>{error}</li>)}</ul>}
          {tool.processing && <div className="space-y-1"><progress className="w-full" aria-label="Resize progress" value={tool.progress.done} max={tool.progress.total || 1} /><p className="text-sm text-muted-foreground">{tool.progress.done} of {tool.progress.total} images processed</p></div>}

          {!!tool.images.length && (
            <ul aria-label="Selected images" className="resize-queue">
              {tool.images.map(image => (
                <li key={image.id}>
                  <div className="min-w-0 flex-1"><p className="truncate" title={image.file.name}>{image.file.name}</p><p className="tool-meta">{image.width} × {image.height} · {formatFileSize(image.file.size)}</p></div>
                  <ToolAction title={`Remove ${image.file.name}`} disabled={busy} onClick={() => tool.removeImage(image.id)}><X aria-hidden="true" /></ToolAction>
                </li>
              ))}
            </ul>
          )}

          {!!tool.results.length && (
            <section aria-label="Resized images" className="resize-results">
              <h2 className="sr-only">Resized images</h2>
                {tool.results.map(result => {
                  const saved = Math.round((1 - result.blob.size / Math.max(1, result.source.file.size)) * 100);
                  return <article key={result.id} className="resize-result">
                    {tool.results.length > 1 && <ImagePreview blob={result.blob} width={result.width} height={result.height} alt={`Resized ${result.filename}`} maxHeight={68} maxWidth={100} />}
                    <div className="min-w-0 flex-1">
                      <p className="truncate" title={result.filename}>{result.filename}</p>
                      {result.placement && <p className="tool-meta">{result.placement.name}</p>}
                      <p className="tool-meta">{result.width} × {result.height} · {formatFileSize(result.blob.size)} · {saved >= 0 ? `${saved}% smaller` : `${-saved}% larger`}</p>
                    </div>
                    <ToolAction title={`Download ${result.filename}${result.placement ? ` (${result.placement.name})` : ''}`} disabled={busy} onClick={() => downloadImage(result.blob, result.filename)}><Download aria-hidden="true" /></ToolAction>
                  </article>;
                })}
            </section>
          )}
        </div>

      <div className="tool-footer resizer-footer">
        <p role="status" aria-live="polite">{tool.loading ? 'Reading images…' : tool.notice || <><ShieldCheck aria-hidden="true" />On-device</>}</p>
        <div aria-label="Resize and download actions" role="group" className="tool-toolbar-actions">
        <Button size="sm" variant={tool.results.length ? 'secondary' : 'default'} className="tool-run" aria-label={tool.processing ? 'Resizing…' : multipleOutputs ? 'Resize images' : 'Resize image'} disabled={busy || !primary || !!validationError} onClick={() => { setSizeOpen(false); setExportOpen(false); void tool.process(); }}><Maximize2 aria-hidden="true" />{tool.processing ? 'Resizing…' : 'Resize'}</Button>
        {tool.processing && <ToolAction title="Cancel resizing" onClick={tool.cancel}><X aria-hidden="true" /></ToolAction>}
        {tool.results.length === 1 && <ToolAction title="Download image" className="tool-action-primary" disabled={busy} onClick={() => downloadImage(tool.results[0].blob, tool.results[0].filename)}><Download aria-hidden="true" /></ToolAction>}
        {tool.results.length > 1 && <ToolAction title={savingZip ? 'Creating ZIP…' : `Download ZIP (${tool.results.length})`} className="tool-action-primary" disabled={busy} onClick={() => void downloadZip()}><Download aria-hidden="true" /></ToolAction>}
        </div>
      </div>
      </section>
    </div>
    <ClientPresets presets={presets} onChange={setPresets} onSelect={(id, nextPlacement) => {
      showPreview(); setClientId(id); setPlacementId(nextPlacement ?? '');
    }} />
    </Dialog>
    </TooltipProvider>
  );
}
