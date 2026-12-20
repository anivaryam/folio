import { toast } from "@/hooks/use-toast";
import { captureHtmlAssets, restoreHtmlAssets } from "./html-assets";

const DATABASE = "folio-workspace";
const STORE = "drafts";
let opening: Promise<IDBDatabase> | undefined;
let initial = new Map<string, unknown>();
let warned = false;
const pending = new Set<Promise<void>>();
const generations = new Map<string, number>();

function reportStorageFailure() {
  if (warned) return;
  warned = true;
  toast({
    title: "Progress is kept for this session only",
    description: "Browser storage is unavailable or full. Keep this tab open and download your work before leaving.",
    variant: "destructive",
  });
}

function database(): Promise<IDBDatabase> {
  if (opening) return opening;
  opening = new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Workspace storage is blocked by another version."));
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); opening = undefined; };
      resolve(db);
    };
  });
  opening.catch(() => { opening = undefined; });
  return opening;
}

/** Hydrate before mounting any tool, so an empty initial render cannot erase a draft. */
export async function hydrateDrafts(): Promise<void> {
  initial = new Map();
  try {
    const db = await database();
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE, "readonly");
      const store = transaction.objectStore(STORE);
      const keys = store.getAllKeys();
      const values = store.getAll();
      transaction.oncomplete = () => {
        try {
          keys.result.forEach((key, index) => {
            if (typeof key === "string") initial.set(key, key === "word.html" ? restoreHtmlAssets(values.result[index]) : values.result[index]);
          });
          resolve();
        } catch (error) { reject(error); }
      };
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } catch { reportStorageFailure(); }
}

function compatible(value: unknown, fallback: unknown): boolean {
  if (fallback === null) return value === null;
  if (Array.isArray(fallback)) return Array.isArray(value);
  if (fallback instanceof Set) return value instanceof Set;
  if (typeof fallback === "object") {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    return Object.entries(fallback).every(([key, child]) => compatible((value as Record<string, unknown>)[key], child));
  }
  return typeof value === typeof fallback && (typeof value !== "number" || Number.isFinite(value));
}

export function readDraft<T>(key: string, fallback: T, validate?: (value: unknown) => value is T): T {
  const value = initial.get(key);
  return (validate ? validate(value) : compatible(value, fallback)) ? value as T : fallback;
}

/** IDB serializes read/write transactions; callers never save files as JSON/base64. */
export function saveDraft(key: string, value: unknown): Promise<void> {
  const generation = (generations.get(key) || 0) + 1;
  generations.set(key, generation);
  const write = (async () => {
    const stored = key === "word.html" && typeof value === "string" ? await captureHtmlAssets(value) : value;
    const db = await database();
    // Capturing a pasted image can finish after a newer edit or Clear.
    if (generations.get(key) !== generation) return;
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE, "readwrite");
      transaction.objectStore(STORE).put(stored, key);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  })().catch(() => { if (generations.get(key) === generation) reportStorageFailure(); });
  pending.add(write);
  void write.finally(() => pending.delete(write));
  return write;
}

export async function flushDrafts(): Promise<void> {
  await Promise.all([...pending]);
}
