import { useEffect, useRef, useState } from 'react';
import {
  inspectFiles, resizeBatch, type BatchResult, type ImageSource, type ResizeSettings,
} from '@/lib/image-resizer/workflow';
import type { Placement } from '@/lib/image-resizer/presets';
import { useDraftState } from "@/hooks/use-draft-state";

function isSources(value: unknown): value is ImageSource[] {
  return Array.isArray(value) && value.every(source => source && typeof source.id === "string" &&
    source.file instanceof File && Number.isFinite(source.width) && source.width > 0 &&
    Number.isFinite(source.height) && source.height > 0);
}

type Completed = { key: string; batch: BatchResult };
function isCompleted(value: unknown): value is Completed | null {
  if (value === null) return true;
  if (!value || typeof value !== "object") return false;
  const record = value as Completed;
  return typeof record.key === "string" && !!record.batch && Array.isArray(record.batch.errors) &&
    Array.isArray(record.batch.results) && record.batch.results.every(result => result &&
      result.blob instanceof Blob && typeof result.filename === "string" &&
      isSources([result.source]) && Number.isFinite(result.width) && Number.isFinite(result.height));
}

export function useImageResizer(
  settings: ResizeSettings,
  placements?: Placement[],
  onImagesLoaded?: (images: ImageSource[]) => void,
) {
  const [images, setImages] = useDraftState<ImageSource[]>("resizer.images", [], isSources);
  const [loading, setLoading] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [completed, setCompleted] = useDraftState<Completed | null>("resizer.completed", null, isCompleted);
  const upload = useRef<AbortController | null>(null);
  const operation = useRef<AbortController | null>(null);
  const key = JSON.stringify([images.map(image => image.id), settings, placements]);
  const currentKey = useRef(key);
  currentKey.current = key;
  const previousKey = useRef(key);

  useEffect(() => {
    if (previousKey.current === key) return;
    previousKey.current = key;
    operation.current?.abort();
    setProcessing(false);
    setCompleted(null);
    setNotice('');
  }, [key, setCompleted]);

  useEffect(() => () => {
    upload.current?.abort();
    operation.current?.abort();
  }, []);

  async function loadFiles(files: File[], append = false) {
    upload.current?.abort();
    operation.current?.abort();
    const controller = new AbortController();
    upload.current = controller;
    if (!append) {
      setImages([]);
      setCompleted(null);
    }
    setErrors([]);
    setNotice('');
    setLoading(true);
    try {
      const inspected = await inspectFiles(append ? [...images.map(image => image.file), ...files] : files, controller.signal);
      if (!controller.signal.aborted) {
        // Initialize the parent's size in the same React batch as the new files.
        // A later effect could otherwise invalidate an immediately started resize.
        onImagesLoaded?.(inspected.sources);
        setImages(append ? inspected.sources.map((source, index) => index < images.length ? images[index] : source) : inspected.sources);
        setErrors(inspected.errors);
      }
    } catch (error) {
      if (!controller.signal.aborted) setErrors([error instanceof Error ? error.message : 'Could not load images.']);
    } finally {
      if (upload.current === controller && !controller.signal.aborted) setLoading(false);
    }
  }

  function clear() {
    upload.current?.abort();
    operation.current?.abort();
    setImages([]);
    setCompleted(null);
    setErrors([]);
    setNotice('');
    setLoading(false);
    setProcessing(false);
  }

  function cancel() {
    operation.current?.abort();
    setProcessing(false);
    setCompleted(null);
    setNotice('Cancelled. Your original files are unchanged.');
  }

  async function process() {
    operation.current?.abort();
    const controller = new AbortController();
    operation.current = controller;
    const startedKey = key;
    setProcessing(true);
    setCompleted(null);
    setErrors([]);
    setNotice('');
    setProgress({ done: 0, total: images.length * (placements?.length || 1) });
    try {
      const batch = await resizeBatch(images, settings, {
        placements, signal: controller.signal,
        onProgress: (done, total) => {
          if (!controller.signal.aborted && currentKey.current === startedKey) setProgress({ done, total });
        },
      });
      if (!controller.signal.aborted && currentKey.current === startedKey) {
        setCompleted({ key: startedKey, batch });
        setErrors(batch.errors);
        setNotice(`${batch.results.length} image${batch.results.length === 1 ? '' : 's'} ready${batch.errors.length ? `; ${batch.errors.length} failed` : ''}.`);
      }
    } catch (error) {
      if (!controller.signal.aborted && currentKey.current === startedKey) {
        setErrors([error instanceof Error ? error.message : 'Could not resize images.']);
      }
    } finally {
      if (operation.current === controller && !controller.signal.aborted) setProcessing(false);
    }
  }

  return {
    images, loading, processing, errors, notice, progress, loadFiles, clear, cancel, process,
    results: completed?.key === key ? completed.batch.results : [],
    removeImage: (id: string) => setImages(current => current.filter(image => image.id !== id)),
  };
}
