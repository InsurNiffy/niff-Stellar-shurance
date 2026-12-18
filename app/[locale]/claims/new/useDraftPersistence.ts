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

/** Supporting documents older than this many days trigger a warning. */
export const DOCUMENT_EXPIRY_DAYS = 90;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Returns true when a supporting document's last-modified date is older than
 * `DOCUMENT_EXPIRY_DAYS` at the time of submission.
 */
export function isDocumentExpired(
  lastModified: number,
  now: number = Date.now(),
): boolean {
  if (!Number.isFinite(lastModified) || lastModified <= 0) return false;
  return now - lastModified > DOCUMENT_EXPIRY_DAYS * MS_PER_DAY;
}

/**
 * Returns the subset of files that are older than the expiry window so the
 * wizard can warn the user before submitting.
 */
export function getExpiredDocuments(
  files: Array<{ name: string; lastModified: number }>,
  now: number = Date.now(),
): Array<{ name: string; lastModified: number }> {
  return files.filter((file) => isDocumentExpired(file.lastModified, now));
}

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

/**
 * Persists only the text fields of a claim draft (amount, details, narrative).
 * File objects are intentionally never serialized — evidence must be
 * re-uploaded on resume.
 */
export function useDraftPersistence(key: string) {
  const [draft, setDraft] = useState<ClaimDraft>(EMPTY_DRAFT);
  const [hydrated, setHydrated] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const submittingRef = useRef(false);

  useEffect(() => {
    setDraft(readDraft(key));
    setHydrated(true);
  }, [key]);

  useEffect(() => {
    if (!hydrated || typeof window === 'undefined') return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      try {
        window.localStorage.setItem(storageKey(key), JSON.stringify(draft));
      } catch {
        // Ignore quota / serialization errors — persistence is best-effort.
      }
    }, 300);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [key, draft, hydrated]);

  const updateField = useCallback(
    <K extends keyof ClaimDraft>(field: K, value: ClaimDraft[K]) => {
      setDraft((prev) => ({ ...prev, [field]: value }));
    },
    [],
  );

  const clearDraft = useCallback(() => {
    setDraft(EMPTY_DRAFT);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(storageKey(key));
      } catch {
        // ignore
      }
    }
  }, [key]);

  /**
   * Guards the claim submit path against double-clicks: a second call while a
   * submission is already pending is ignored, and `submitting` is exposed so
   * the Submit control can be disabled for clear UI feedback.
   */
  const submitClaim = useCallback(async (submit: () => Promise<void>) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      await submit();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, []);

  return { draft, updateField, clearDraft, hydrated, submitting, submitClaim };
}
