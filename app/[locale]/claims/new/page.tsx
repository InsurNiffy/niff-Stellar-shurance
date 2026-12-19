'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? '';
const DRAFT_KEY = 'claim-wizard-draft';

const STEPS = ['Amount', 'Details', 'Evidence', 'Narrative', 'Review'] as const;
type Step = (typeof STEPS)[number];

const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'];
const ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.pdf'];
const MAX_FILE_SIZE = 10 * 1024 * 1024;

interface EvidenceItem {
  name: string;
  size: number;
  cid: string;
  hash: string;
}

interface DraftState {
  amount: string;
  incidentDate: string;
  category: string;
  details: string;
  narrative: string;
}

const EMPTY_DRAFT: DraftState = {
  amount: '',
  incidentDate: '',
  category: '',
  details: '',
  narrative: '',
};

function useDraftPersistence() {
  const [draft, setDraft] = useState<DraftState>(EMPTY_DRAFT);
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<DraftState>;
        setDraft({ ...EMPTY_DRAFT, ...parsed });
        setRestored(true);
      }
    } catch {
      // ignore malformed drafts
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch {
      // storage may be unavailable
    }
  }, [draft]);

  const update = useCallback(<K extends keyof DraftState>(key: K, value: DraftState[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  }, []);

  const clear = useCallback(() => {
    setDraft(EMPTY_DRAFT);
    try {
      window.localStorage.removeItem(DRAFT_KEY);
    } catch {
      // ignore
    }
  }, []);

  return { draft, update, clear, restored };
}

async function computeHash(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function validateFile(file: File): string | null {
  const lowerName = file.name.toLowerCase();
  const hasAllowedExt = ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  const hasAllowedMime = ALLOWED_MIME_TYPES.includes(file.type);
  if (!hasAllowedExt && !hasAllowedMime) {
    return `${file.name}: only photos (JPG, PNG, WEBP, GIF) and PDF files are allowed`;
  }
  if (file.size > MAX_FILE_SIZE) {
    return `${file.name}: file exceeds the 10MB limit`;
  }
  return null;
}

export default function ClaimWizardPage() {
  const router = useRouter();
  const { draft, update, clear, restored } = useDraftPersistence();
  const [stepIndex, setStepIndex] = useState(0);
  const [evidence, setEvidence] = useState<EvidenceItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const submittingRef = useRef(false);

  const step: Step = STEPS[stepIndex];

  const amountValid = useMemo(() => {
    const n = Number(draft.amount);
    return draft.amount.trim() !== '' && Number.isFinite(n) && n > 0;
  }, [draft.amount]);

  const detailsValid = useMemo(
    () => draft.incidentDate.trim() !== '' && draft.category.trim() !== '' && draft.details.trim() !== '',
    [draft.incidentDate, draft.category, draft.details],
  );

  const narrativeValid = draft.narrative.trim().length > 0;

  const canAdvance = useMemo(() => {
    switch (step) {
      case 'Amount':
        return amountValid;
      case 'Details':
        return detailsValid;
      case 'Evidence':
        return evidence.length > 0 && !uploading;
      case 'Narrative':
        return narrativeValid;
      default:
        return true;
    }
  }, [step, amountValid, detailsValid, evidence.length, uploading, narrativeValid]);

  const handleFiles = useCallback(async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError(null);

    const accepted: File[] = [];
    const validationErrors: string[] = [];
    for (const file of Array.from(files)) {
      const validationError = validateFile(file);
      if (validationError) {
        validationErrors.push(validationError);
      } else {
        accepted.push(file);
      }
    }

    if (validationErrors.length > 0) {
      setError(validationErrors.join('; '));
    }
    if (accepted.length === 0) {
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setUploading(true);
    try {
      const uploaded: EvidenceItem[] = [];
      for (const file of accepted) {
        const hash = await computeHash(file);
        const form = new FormData();
        form.append('file', file);
        const res = await fetch(`${API_BASE}/ipfs/upload`, { method: 'POST', body: form });
        if (!res.ok) throw new Error(`Upload failed (${res.status})`);
        const data = (await res.json()) as { cid?: string; hash?: string };
        uploaded.push({
          name: file.name,
          size: file.size,
          cid: data.cid ?? '',
          hash: data.hash ?? hash,
        });
      }
      setEvidence((prev) => [...prev, ...uploaded]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }, []);

  const removeEvidence = useCallback((cid: string) => {
    setEvidence((prev) => prev.filter((item) => item.cid !== cid));
  }, []);

  const handleSubmit = useCallback(async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const buildRes = await fetch(`${API_BASE}/claims/build-transaction`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: draft.amount,
          incidentDate: draft.incidentDate,
          category: draft.category,
          details: draft.details,
          narrative: draft.narrative,
          evidence: evidence.map((e) => ({ cid: e.cid, hash: e.hash, name: e.name })),
        }),
      });
      if (!buildRes.ok) throw new Error(`Failed to build transaction (${buildRes.status})`);
      const { xdr } = (await buildRes.json()) as { xdr: string };

      const submitRes = await fetch(`${API_BASE}/tx/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ xdr }),
      });
      if (!submitRes.ok) throw new Error(`Failed to submit transaction (${submitRes.status})`);

      clear();
      router.push('/claims');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, [draft, evidence, clear, router]);

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-semibold">File a Claim</h1>

      <ol className="mt-6 flex flex-wrap gap-2 text-sm">
        {STEPS.map((s, i) => (
          <li
            key={s}
            className={`rounded-full px-3 py-1 ${
              i === stepIndex
                ? 'bg-blue-600 text-white'
                : i < stepIndex
                  ? 'bg-blue-100 text-blue-700'
                  : 'bg-gray-100 text-gray-500'
            }`}
          >
            {i + 1}. {s}
          </li>
        ))}
      </ol>

      {restored && stepIndex === 0 && (
        <p className="mt-4 rounded bg-yellow-50 px-3 py-2 text-sm text-yellow-800">
          Draft restored. Uploaded evidence must be re-uploaded.
        </p>
      )}

      <div className="mt-6 space-y-4">
        {step === 'Amount' && (
          <label className="block">
            <span className="text-sm font-medium">Claim amount</span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={draft.amount}
              onChange={(e) => update('amount', e.target.value)}
              className="mt-1 w-full rounded border px-3 py-2"
              placeholder="0.00"
            />
          </label>
        )}

        {step === 'Details' && (
          <div className="space-y-4">
            <label className="block">
              <span className="text-sm font-medium">Incident date</span>
              <input
                type="date"
                value={draft.incidentDate}
                onChange={(e) => update('incidentDate', e.target.value)}
                className="mt-1 w-full rounded border px-3 py-2"
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium">Category</span>
              <input
                type="text"
                value={draft.category}
                onChange={(e) => update('category', e.target.value)}
                className="mt-1 w-full rounded border px-3 py-2"
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium">Details</span>
              <textarea
                value={draft.details}
                onChange={(e) => update('details', e.target.value)}
                className="mt-1 w-full rounded border px-3 py-2"
                rows={4}
              />
            </label>
          </div>
        )}

        {step === 'Evidence' && (
          <div className="space-y-4">
            <div>
              <span className="text-sm font-medium">Supporting documents</span>
              <p className="text-xs text-gray-500">Upload photos (JPG, PNG, WEBP, GIF) or PDF files, up to 10MB each.</p>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*,application/pdf"
                onChange={(e) => handleFiles(e.target.files)}
                disabled={uploading}
                className="mt-2 block w-full text-sm"
              />
              {uploading && <p className="mt-2 text-sm text-gray-500">Uploading…</p>}
            </div>
            {evidence.length > 0 && (
              <ul className="space-y-2">
                {evidence.map((item) => (
                  <li
                    key={item.cid || item.hash}
                    className="flex items-center justify-between rounded border px-3 py-2 text-sm"
                  >
                    <span className="truncate">{item.name}</span>
                    <button
                      type="button"
                      onClick={() => removeEvidence(item.cid)}
                      className="ml-2 text-red-600"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {step === 'Narrative' && (
          <label className="block">
            <span className="text-sm font-medium">Narrative</span>
            <textarea
              value={draft.narrative}
              onChange={(e) => update('narrative', e.target.value)}
              className="mt-1 w-full rounded border px-3 py-2"
              rows={6}
            />
          </label>
        )}

        {step === 'Review' && (
          <div className="space-y-2 text-sm">
            <p>
              <span className="font-medium">Amount:</span> {draft.amount}
            </p>
            <p>
              <span className="font-medium">Incident date:</span> {draft.incidentDate}
            </p>
            <p>
              <span className="font-medium">Category:</span> {draft.category}
            </p>
            <p>
              <span className="font-medium">Details:</span> {draft.details}
            </p>
            <p>
              <span className="font-medium">Narrative:</span> {draft.narrative}
            </p>
            <p>
              <span className="font-medium">Evidence:</span> {evidence.length} file(s)
            </p>
          </div>
        )}
      </div>

      {error && (
        <p className="mt-4 rounded bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          {error}
        </p>
      )}

      <div className="mt-6 flex justify-between">
        <button
          type="button"
          onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
          disabled={stepIndex === 0 || submitting}
          className="rounded border px-4 py-2 text-sm disabled:opacity-50"
        >
          Back
        </button>
        {stepIndex < STEPS.length - 1 ? (
          <button
            type="button"
            onClick={() => setStepIndex((i) => Math.min(STEPS.length - 1, i + 1))}
            disabled={!canAdvance}
            className="rounded bg-blue-600 px-4 py-2 text-sm text-white disabled:opacity-50"
          >
            Next
          </button>
        ) : (
          <button
            type="button"
            onClick={handleSubmit}
            disabled={submitting || uploading}
            className="rounded bg-blue-600 px-4 py-2 text-sm text-white disabled:opacity-50"
          >
            {submitting ? 'Submitting…' : 'Submit claim'}
          </button>
        )}
      </div>
    </main>
  );
}
