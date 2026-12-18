'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

const DRAFT_KEY = 'claim-wizard-draft';
const EVIDENCE_MAX_AGE_DAYS = 90;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const STEPS = ['Amount', 'Details', 'Evidence', 'Narrative', 'Review'] as const;
type Step = (typeof STEPS)[number];

interface DraftText {
  amount: string;
  policyId: string;
  incidentDate: string;
  details: string;
  narrative: string;
}

interface EvidenceItem {
  name: string;
  cid: string;
  hash: string;
  size: number;
  lastModified?: number;
}

const EMPTY_DRAFT: DraftText = {
  amount: '',
  policyId: '',
  incidentDate: '',
  details: '',
  narrative: '',
};

function useDraftPersistence() {
  const [draft, setDraft] = useState<DraftText>(EMPTY_DRAFT);
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<DraftText>;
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

  const update = useCallback((patch: Partial<DraftText>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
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

async function sha256Hex(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function isEvidenceExpired(item: EvidenceItem, now: number = Date.now()): boolean {
  if (!item.lastModified) return false;
  return now - item.lastModified > EVIDENCE_MAX_AGE_DAYS * MS_PER_DAY;
}

interface OcrFields {
  amount?: string;
  policyId?: string;
  incidentDate?: string;
  details?: string;
  narrative?: string;
}

function normalizeDate(raw: string): string {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return '';
}

function parseOcrText(text: string): OcrFields {
  const fields: OcrFields = {};
  const amountMatch = text.match(/(?:amount|total|claim)\s*[:\-]?\s*[$€£]?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i);
  if (amountMatch) {
    fields.amount = amountMatch[1].replace(/,/g, '');
  }
  const policyMatch = text.match(/policy\s*(?:id|number|no\.?|#)?\s*[:\-]?\s*([A-Za-z0-9-]{4,})/i);
  if (policyMatch) {
    fields.policyId = policyMatch[1];
  }
  const dateMatch = text.match(/(?:incident|date|loss)\s*(?:date)?\s*[:\-]?\s*([0-9]{4}-[0-9]{2}-[0-9]{2}|[0-9]{1,2}\/[0-9]{1,2}\/[0-9]{2,4}|[A-Za-z]+\s+[0-9]{1,2},?\s+[0-9]{4})/i);
  if (dateMatch) {
    const normalized = normalizeDate(dateMatch[1]);
    if (normalized) fields.incidentDate = normalized;
  }
  const detailsMatch = text.match(/(?:details|description|incident)\s*[:\-]?\s*([^\n]{5,})/i);
  if (detailsMatch) {
    fields.details = detailsMatch[1].trim();
  }
  return fields;
}

export default function ClaimWizard() {
  const { draft, update, clear, restored } = useDraftPersistence();
  const [stepIndex, setStepIndex] = useState(0);
  const [evidence, setEvidence] = useState<EvidenceItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [ocrRunning, setOcrRunning] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [ocrPrefilled, setOcrPrefilled] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const submittingRef = useRef(false);

  const step: Step = STEPS[stepIndex];

  const expiredEvidence = useMemo(
    () => evidence.filter((item) => isEvidenceExpired(item)),
    [evidence],
  );

  const canAdvance = useMemo(() => {
    switch (step) {
      case 'Amount':
        return draft.amount.trim() !== '' && Number(draft.amount) > 0;
      case 'Details':
        return draft.policyId.trim() !== '' && draft.incidentDate.trim() !== '';
      case 'Evidence':
        return evidence.length > 0;
      case 'Narrative':
        return draft.narrative.trim().length > 0;
      default:
        return true;
    }
  }, [step, draft, evidence]);

  const runOcr = useCallback(
    async (file: File) => {
      setOcrRunning(true);
      setOcrError(null);
      try {
        const form = new FormData();
        form.append('file', file);
        const res = await fetch('/ocr/parse', { method: 'POST', body: form });
        if (!res.ok) throw new Error(`OCR failed (${res.status})`);
        const data = (await res.json()) as { text?: string; fields?: OcrFields };
        const fields = data.fields ?? (data.text ? parseOcrText(data.text) : {});
        const patch: Partial<DraftText> = {};
        const prefilled: string[] = [];
        if (fields.amount && !draft.amount.trim()) {
          patch.amount = fields.amount;
          prefilled.push('amount');
        }
        if (fields.policyId && !draft.policyId.trim()) {
          patch.policyId = fields.policyId;
          prefilled.push('policyId');
        }
        if (fields.incidentDate && !draft.incidentDate.trim()) {
          patch.incidentDate = fields.incidentDate;
          prefilled.push('incidentDate');
        }
        if (fields.details && !draft.details.trim()) {
          patch.details = fields.details;
          prefilled.push('details');
        }
        if (fields.narrative && !draft.narrative.trim()) {
          patch.narrative = fields.narrative;
          prefilled.push('narrative');
        }
        if (prefilled.length > 0) {
          update(patch);
          setOcrPrefilled((prev) => Array.from(new Set([...prev, ...prefilled])));
        }
      } catch (err) {
        setOcrError(err instanceof Error ? err.message : 'OCR failed');
      } finally {
        setOcrRunning(false);
      }
    },
    [draft, update],
  );

  const handleFiles = useCallback(async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    setUploadError(null);
    try {
      const uploaded: EvidenceItem[] = [];
      for (const file of Array.from(files)) {
        const hash = await sha256Hex(file);
        const form = new FormData();
        form.append('file', file);
        const res = await fetch('/ipfs/upload', { method: 'POST', body: form });
        if (!res.ok) throw new Error(`Upload failed (${res.status})`);
        const data = (await res.json()) as { cid?: string; hash?: string };
        uploaded.push({
          name: file.name,
          cid: data.cid ?? '',
          hash: data.hash ?? hash,
          size: file.size,
          lastModified: file.lastModified,
        });
        if (file.type.startsWith('image/') || file.type === 'application/pdf') {
          await runOcr(file);
        }
      }
      setEvidence((prev) => [...prev, ...uploaded]);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }, [runOcr]);

  const removeEvidence = useCallback((cid: string) => {
    setEvidence((prev) => prev.filter((item) => item.cid !== cid));
  }, []);

  const handleSubmit = useCallback(async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const buildRes = await fetch('/claims/build-transaction', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: draft.amount,
          policyId: draft.policyId,
          incidentDate: draft.incidentDate,
          details: draft.details,
          narrative: draft.narrative,
          evidence: evidence.map((e) => ({ cid: e.cid, hash: e.hash, name: e.name })),
        }),
      });
      if (!buildRes.ok) throw new Error(`Build failed (${buildRes.status})`);
      const { xdr } = (await buildRes.json()) as { xdr: string };

      const submitRes = await fetch('/tx/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ xdr }),
      });
      if (!submitRes.ok) throw new Error(`Submit failed (${submitRes.status})`);
      const result = (await submitRes.json()) as { hash?: string };
      setTxHash(result.hash ?? 'submitted');
      clear();
      setEvidence([]);
      setOcrPrefilled([]);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Submission failed');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, [draft, evidence, clear]);

  if (txHash) {
    return (
      <div className="mx-auto max-w-2xl p-6">
        <h1 className="text-2xl font-semibold">Claim submitted</h1>
        <p className="mt-2 text-sm text-gray-600">Transaction: {txHash}</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl p-6">
      <h1 className="text-2xl font-semibold">File a claim</h1>
      {restored && (
        <p className="mt-2 text-sm text-amber-600">
          Draft restored. Evidence files must be re-uploaded.
        </p>
      )}
      {ocrPrefilled.length > 0 && (
        <p className="mt-2 text-sm text-blue-600">
          Pre-filled from OCR: {ocrPrefilled.join(', ')}. Please review and correct as needed.
        </p>
      )}
      {ocrRunning && (
        <p className="mt-2 text-sm text-gray-600">Extracting text from document…</p>
      )}
      {ocrError && (
        <p className="mt-2 text-sm text-red-600">{ocrError}</p>
      )}

      <ol className="mt-4 flex gap-2 text-xs">
        {STEPS.map((s, i) => (
          <li
            key={s}
            className={`rounded px-2 py-1 ${i === stepIndex ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600'}`}
          >
            {i + 1}. {s}
          </li>
        ))}
      </ol>

      <div className="mt-6 space-y-4">
        {step === 'Amount' && (
          <label className="block">
            <span className="text-sm font-medium">Claim amount</span>
            <input
              type="number"
              min="0"
              value={draft.amount}
              onChange={(e) => update({ amount: e.target.value })}
              className="mt-1 w-full rounded border px-3 py-2"
            />
          </label>
        )}

        {step === 'Details' && (
          <>
            <label className="block">
              <span className="text-sm font-medium">Policy ID</span>
              <input
                type="text"
                value={draft.policyId}
                onChange={(e) => update({ policyId: e.target.value })}
                className="mt-1 w-full rounded border px-3 py-2"
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium">Incident date</span>
              <input
                type="date"
                value={draft.incidentDate}
                onChange={(e) => update({ incidentDate: e.target.value })}
                className="mt-1 w-full rounded border px-3 py-2"
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium">Details</span>
              <textarea
                value={draft.details}
                onChange={(e) => update({ details: e.target.value })}
                rows={4}
                className="mt-1 w-full rounded border px-3 py-2"
              />
            </label>
          </>
        )}

        {step === 'Evidence' && (
          <div className="space-y-3">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              onChange={(e) => handleFiles(e.target.files)}
              disabled={uploading}
              className="block w-full text-sm"
            />
            {uploading && <p className="text-sm text-gray-600">Uploading…</p>}
            {uploadError && <p className="text-sm text-red-600">{uploadError}</p>}
            {expiredEvidence.length > 0 && (
              <p className="text-sm text-amber-600">
                Warning: {expiredEvidence.length} supporting document
                {expiredEvidence.length > 1 ? 's are' : ' is'} older than{' '}
                {EVIDENCE_MAX_AGE_DAYS} days. Please confirm the document is still
                valid before submitting.
              </p>
            )}
            <ul className="space-y-2">
              {evidence.map((item) => (
                <li
                  key={item.cid || item.hash}
                  className="flex items-center justify-between rounded border px-3 py-2 text-sm"
                >
                  <span className="truncate">
                    {item.name}
                    {isEvidenceExpired(item) && (
                      <span className="ml-2 text-amber-600">(older than {EVIDENCE_MAX_AGE_DAYS} days)</span>
                    )}
                  </span>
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
          </div>
        )}

        {step === 'Narrative' && (
          <label className="block">
            <span className="text-sm font-medium">Narrative</span>
            <textarea
              value={draft.narrative}
              onChange={(e) => update({ narrative: e.target.value })}
              rows={6}
              className="mt-1 w-full rounded border px-3 py-2"
            />
          </label>
        )}

        {step === 'Review' && (
          <dl className="space-y-2 text-sm">
            <div>
              <dt className="font-medium">Amount</dt>
              <dd>{draft.amount}</dd>
            </div>
            <div>
              <dt className="font-medium">Policy ID</dt>
              <dd>{draft.policyId}</dd>
            </div>
            <div>
              <dt className="font-medium">Incident date</dt>
              <dd>{draft.incidentDate}</dd>
            </div>
            <div>
              <dt className="font-medium">Details</dt>
              <dd>{draft.details}</dd>
            </div>
            <div>
              <dt className="font-medium">Narrative</dt>
              <dd>{draft.narrative}</dd>
            </div>
            <div>
              <dt className="font-medium">Evidence</dt>
              <dd>{evidence.map((e) => e.name).join(', ')}</dd>
            </div>
          </dl>
          {expiredEvidence.length > 0 && (
            <p className="text-sm text-amber-600">
              Warning: {expiredEvidence.length} supporting document
              {expiredEvidence.length > 1 ? 's are' : ' is'} older than{' '}
              {EVIDENCE_MAX_AGE_DAYS} days at time of submission.
            </p>
          )}
          {submitError && <p className="text-sm text-red-600">{submitError}</p>}
        )}
      </div>

      {submitError && <p className="mt-4 text-sm text-red-600">{submitError}</p>}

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
            disabled={!canAdvance || uploading || ocrRunning}
            className="rounded bg-blue-600 px-4 py-2 text-sm text-white disabled:opacity-50"
          >
            Next
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setStepIndex((i) => Math.min(STEPS.length - 1, i + 1))}
            disabled={!canAdvance || uploading || ocrRunning}
            className="rounded bg-blue-600 px-4 py-2 text-sm text-white disabled:opacity-50"
          >
            Next
          </button>
        ) : (
          <button
            type="button"
            onClick={handleSubmit}
            disabled={submitting || uploading || ocrRunning}
            className="rounded bg-blue-600 px-4 py-2 text-sm text-white disabled:opacity-50"
          >
            {submitting ? 'Submitting…' : 'Submit claim'}
          </button>
        )}
      </div>
    </div>
  );
}
