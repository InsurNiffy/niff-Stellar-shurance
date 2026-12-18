'use client';

import { useCallback, useRef, useState } from 'react';

export interface EvidenceFile {
  name: string;
  size: number;
  type: string;
  cid: string;
  hash: string;
  lastModified?: number;
}

export interface OcrClaimFields {
  incidentDate?: string;
  incidentLocation?: string;
  description?: string;
  amount?: string;
  policyNumber?: string;
  claimantName?: string;
}

interface EvidenceStepProps {
  files: EvidenceFile[];
  onChange: (files: EvidenceFile[]) => void;
  apiBaseUrl?: string;
  onOcrExtracted?: (fields: OcrClaimFields) => void;
}

interface UploadResponse {
  cid?: string;
  hash?: string;
  IpfsHash?: string;
}

const MAX_DOCUMENT_AGE_DAYS = 90;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function isExpiredDocument(file: EvidenceFile, now: number = Date.now()): boolean {
  if (typeof file.lastModified !== 'number') return false;
  return now - file.lastModified > MAX_DOCUMENT_AGE_DAYS * MS_PER_DAY;
}

interface OcrResponse {
  text?: string;
  fields?: OcrClaimFields;
}

const OCR_FIELD_PATTERNS: Array<{
  key: keyof OcrClaimFields;
  pattern: RegExp;
}> = [
  {
    key: 'incidentDate',
    pattern: /(?:date(?:\s+of\s+(?:incident|loss))?|incident\s+date)\s*[:\-]\s*([^\n]+)/i,
  },
  {
    key: 'incidentLocation',
    pattern: /(?:location|place\s+of\s+(?:incident|loss))\s*[:\-]\s*([^\n]+)/i,
  },
  {
    key: 'amount',
    pattern: /(?:amount|claim\s+amount|total)\s*[:\-]\s*([^\n]+)/i,
  },
  {
    key: 'policyNumber',
    pattern: /(?:policy\s*(?:number|no\.?|#))\s*[:\-]\s*([^\n]+)/i,
  },
  {
    key: 'claimantName',
    pattern: /(?:claimant|name|insured)\s*[:\-]\s*([^\n]+)/i,
  },
  {
    key: 'description',
    pattern: /(?:description|details|incident\s+description)\s*[:\-]\s*([^\n]+)/i,
  },
];

function parseOcrFields(text: string): OcrClaimFields {
  const fields: OcrClaimFields = {};
  for (const { key, pattern } of OCR_FIELD_PATTERNS) {
    const match = text.match(pattern);
    if (match && match[1]) {
      const value = match[1].trim();
      if (value) fields[key] = value;
    }
  }
  return fields;
}
}

async function sha256Hex(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export default function EvidenceStep({
  files,
  onChange,
  apiBaseUrl = '',
  onOcrExtracted,
}: EvidenceStepProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ocrRunning, setOcrRunning] = useState(false);
  const [ocrFields, setOcrFields] = useState<OcrClaimFields | null>(null);

  const runOcr = useCallback(
    async (file: File) => {
      if (!onOcrExtracted) return;
      setOcrRunning(true);
      try {
        const body = new FormData();
        body.append('file', file);
        const res = await fetch(`${apiBaseUrl}/ocr/extract`, {
          method: 'POST',
          body,
        });
        if (!res.ok) return;
        const data: OcrResponse = await res.json();
        const fields = data.fields ?? (data.text ? parseOcrFields(data.text) : {});
        if (Object.keys(fields).length > 0) {
          setOcrFields(fields);
          onOcrExtracted(fields);
        }
      } catch {
        // OCR is best-effort; ignore failures so upload still succeeds.
      } finally {
        setOcrRunning(false);
      }
    },
    [apiBaseUrl, onOcrExtracted],
  );

  const handleFiles = useCallback(
    async (selected: FileList | null) => {
      if (!selected || selected.length === 0) return;
      setError(null);
      setUploading(true);
      try {
        const uploaded: EvidenceFile[] = [];
        for (const file of Array.from(selected)) {
          const hash = await sha256Hex(file);
          const body = new FormData();
          body.append('file', file);
          const res = await fetch(`${apiBaseUrl}/ipfs/upload`, {
            method: 'POST',
            body,
          });
          if (!res.ok) {
            throw new Error(`Upload failed (${res.status})`);
          }
          const data: UploadResponse = await res.json();
          const cid = data.cid ?? data.IpfsHash;
          if (!cid) {
            throw new Error('Upload response missing CID');
          }
          uploaded.push({
            name: file.name,
            size: file.size,
            type: file.type,
            cid,
            hash: data.hash ?? hash,
            lastModified: file.lastModified,
          });
          await runOcr(file);
        }
        onChange([...files, ...uploaded]);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Upload failed');
      } finally {
        setUploading(false);
        if (inputRef.current) inputRef.current.value = '';
      }
    },
    [apiBaseUrl, files, onChange, runOcr],
  );

  const removeFile = (cid: string) => {
    onChange(files.filter((f) => f.cid !== cid));
  };

  const expiredFiles = files.filter((f) => isExpiredDocument(f));

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Evidence</h2>
        <p className="text-sm text-gray-500">
          Upload supporting documents. Files are stored on IPFS and their
          hashes are recorded on-chain.
        </p>
      </div>

      <div className="rounded-lg border border-dashed border-gray-300 p-6 text-center">
        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {uploading ? 'Uploading…' : 'Select files'}
        </button>
      </div>

      {ocrRunning && (
        <p className="text-sm text-gray-500">
          Extracting claim details from document…
        </p>
      )}

      {ocrFields && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm">
          <p className="font-medium text-blue-800">
            Claim fields pre-filled from OCR
          </p>
          <p className="text-xs text-blue-700">
            Review and correct these values in the claim form before
            submitting.
          </p>
        </div>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}

      {expiredFiles.length > 0 && (
        <div
          role="alert"
          className="rounded-md border border-yellow-300 bg-yellow-50 p-3 text-sm text-yellow-800"
        >
          <p className="font-medium">
            Some supporting documents are older than {MAX_DOCUMENT_AGE_DAYS} days.
          </p>
          <p>
            Documents such as medical reports must be dated within the last{' '}
            {MAX_DOCUMENT_AGE_DAYS} days at time of submission. Please review:{' '}
            {expiredFiles.map((f) => f.name).join(', ')}.
          </p>
        </div>
      )}

      {files.length > 0 && (
        <ul className="divide-y divide-gray-200 rounded-lg border border-gray-200">
          {files.map((file) => {
            const expired = isExpiredDocument(file);
            return (
              <li key={file.cid} className="flex items-start justify-between gap-4 p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{file.name}</p>
                  <p className="truncate text-xs text-gray-500">CID: {file.cid}</p>
                  <p className="truncate text-xs text-gray-500">Hash: {file.hash}</p>
                  {expired && (
                    <p className="text-xs text-yellow-700">
                      Older than {MAX_DOCUMENT_AGE_DAYS} days
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => removeFile(file.cid)}
                  className="text-sm text-red-600 hover:underline"
                >
                  Remove
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
