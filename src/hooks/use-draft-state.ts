import { useEffect, useState } from "react";
import { readDraft, saveDraft } from "@/lib/workspace/drafts";

/** Behaves like useState; the startup snapshot is consumed only on first mount. */
export function useDraftState<T>(key: string, fallback: T, validate?: (value: unknown) => value is T) {
  const [value, setValue] = useState<T>(() => readDraft(key, fallback, validate));
  useEffect(() => { void saveDraft(key, value); }, [key, value]);
  return [value, setValue] as const;
}
