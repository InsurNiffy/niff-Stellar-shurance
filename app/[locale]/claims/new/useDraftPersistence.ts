'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export type ClaimDraft = {
  amount: string;
  details: string;
  narrative: string;
};

const EMPTY_DRAFT: ClaimDraft = {
  amount: '',
  details: '',
  narrative: '',
};

const STORAGE_PREFIX = 'claim-draft:';

function storageKey(key: string): string {
  return `${STORAGE_PREFIX}${key}`;
}

function readDraft(key: string): ClaimDraft {
  if (typeof window === 'undefined') return EMPTY_DRAFT;
  try {
    const raw = window.localStorage.getItem(storageKey(key));
    if (!raw) return EMPTY_DRAFT;
    const parsed = JSON.parse(raw) as Partial<ClaimDraft>;
    return {
      amount: typeof parsed.amount === 'string' ? parsed.amount : '',
      details: typeof parsed.details === 'string' ? parsed.details : '',
      narrative: typeof parsed.narrative === 'string' ? parsed.narrative : '',
    };
  } catch {
    return EMPTY_DRAFT;
  }
}

function writeDraft(key: string, draft: ClaimDraft): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKey(key), JSON.stringify(draft));
  } catch {
    // Ignore quota / serialization errors — persistence is best-effort.
  }
}

/**
 * Persists only the text fields of a claim draft (amount, details, narrative).
 * File objects are intentionally never serialized — evidence must be
 * re-uploaded on resume.
 */
export function useDraftPersistence(key: string) {
  const [draft, setDraft] = useState<ClaimDraft>(EMPTY_DRAFT);
  const [hydrated, setHydrated] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftRef = useRef<ClaimDraft>(EMPTY_DRAFT);

  useEffect(() => {
    const restored = readDraft(key);
    draftRef.current = restored;
    setDraft(restored);
    setHydrated(true);
  }, [key]);

  useEffect(() => {
    if (!hydrated || typeof window === 'undefined') return;
    draftRef.current = draft;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      writeDraft(key, draft);
    }, 300);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [key, draft, hydrated]);

  // Flush pending edits immediately when the page is hidden or unloaded
  // (e.g. browser back/forward navigation) so the debounced save is not lost.
  useEffect(() => {
    if (!hydrated || typeof window === 'undefined') return;
    const flush = () => {
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
        saveTimer.current = null;
      }
      writeDraft(key, draftRef.current);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [key, hydrated]);

  const updateField = useCallback(
    <K extends keyof ClaimDraft>(field: K, value: ClaimDraft[K]) => {
      setDraft((prev) => {
        const next = { ...prev, [field]: value };
        draftRef.current = next;
        return next;
      });
    },
    [],
  );

  const clearDraft = useCallback(() => {
    draftRef.current = EMPTY_DRAFT;
    setDraft(EMPTY_DRAFT);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(storageKey(key));
      } catch {
        // ignore
      }
    }
  }, [key]);

  return { draft, updateField, clearDraft, hydrated };
}
