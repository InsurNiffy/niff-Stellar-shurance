'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';

type PolicyStatus = 'active' | 'grace' | 'expired' | 'terminated';
type PolicyType = 'auto' | 'home' | 'life' | 'health';

interface Policy {
  id: string;
  policyNumber: string;
  status: PolicyStatus;
  type: PolicyType;
  asset: string;
  coverage: string;
  currency: string;
  decimals: number;
  expiresAt: string;
  openClaims: number;
  owner?: string;
}

interface PoliciesResponse {
  items: Policy[];
  nextCursor: string | null;
}

const STATUS_LABELS: Record<PolicyStatus, string> = {
  active: 'Active',
  grace: 'Grace period',
  expired: 'Expired',
  terminated: 'Terminated',
};

const STATUS_STYLES: Record<PolicyStatus, string> = {
  active: 'bg-green-100 text-green-800 border-green-300',
  grace: 'bg-amber-100 text-amber-800 border-amber-300',
  expired: 'bg-gray-100 text-gray-700 border-gray-300',
  terminated: 'bg-red-100 text-red-800 border-red-300',
};

const TYPE_LABELS: Record<PolicyType, string> = {
  auto: 'Auto',
  home: 'Home',
  life: 'Life',
  health: 'Health',
};

const STATUS_OPTIONS: PolicyStatus[] = ['active', 'grace', 'expired', 'terminated'];
const TYPE_OPTIONS: PolicyType[] = ['auto', 'home', 'life', 'health'];

// Centralized React Query-style config for policy queries (issue #1853).
// Policies are blockchain-backed and change infrequently, so we cache them
// longer than the default and only retry transient (non-4xx) failures.
const POLICIES_STALE_TIME_MS = 30_000;
const POLICIES_RETRY_COUNT = 3;
const POLICIES_RETRY_BASE_DELAY_MS = 1_000;

function isClientError(error: unknown): boolean {
  const status = (error as { status?: number } | null)?.status;
  return typeof status === 'number' && status >= 400 && status < 500;
}

function retryDelay(attemptIndex: number): number {
  return Math.min(POLICIES_RETRY_BASE_DELAY_MS * 2 ** attemptIndex, 30_000);
}

/**
 * Validate a Stellar public key (G... address, 56 chars, base32 alphabet).
 * Rejects empty, zero, and malformed addresses before a transfer is attempted.
 */
function isValidStellarAddress(address: string): boolean {
  const trimmed = address.trim();
  if (!/^G[A-Z2-7]{55}$/.test(trimmed)) return false;
  // Reject the all-zero placeholder address.
  if (/^G0+$/.test(trimmed)) return false;
  return true;
}

/**
 * Format a raw minor-unit token amount (bigint) into a locale-aware string.
 * Uses bigint/string arithmetic only — never JavaScript `number`.
 */
function formatTokenAmount(raw: bigint, decimals: number, locale: string): string {
  const negative = raw < 0n;
  const abs = negative ? -raw : raw;
  const base = 10n ** BigInt(decimals);
  const whole = abs / base;
  const fraction = abs % base;

  const wholeStr = whole.toString();
  const fractionStr = decimals > 0 ? fraction.toString().padStart(decimals, '0') : '';

  let formattedWhole: string;

  try {
    formattedWhole = new Intl.NumberFormat(locale, { useGrouping: true }).format(
      BigInt(wholeStr),
    );
  } catch {
    formattedWhole = wholeStr;
  }

  const trimmedFraction = fractionStr.replace(/0+$/, '');
  const decimalSeparator = (() => {
    try {
      return (
        new Intl.NumberFormat(locale).formatToParts(0).find((p) => p.type === 'decimal')
          ?.value ?? '.'
      );
    } catch {
      return '.';
    }
  })();

  const body = trimmedFraction
    ? `${formattedWhole}${decimalSeparator}${trimmedFraction}`
    : formattedWhole;

  return negative ? `-${body}` : body;
}

function formatCurrency(amount: string, currency: string, decimals: number, locale: string): string {
  try {
    const formatted = formatTokenAmount(BigInt(amount), decimals, locale);
    return `${formatted} ${currency}`;
  } catch {
    return `${currency} ${amount}`;
  }
}

function formatCountdown(expiresAt: string): string {
  const diff = new Date(expiresAt).getTime() - Date.now();
  if (Number.isNaN(diff)) return '—';
  if (diff <= 0) return 'Expired';
  const days = Math.floor(diff / 86_400_000);
  if (days >= 1) return `${days} day${days === 1 ? '' : 's'} left`;
  const hours = Math.floor(diff / 3_600_000);
  if (hours >= 1) return `${hours} hour${hours === 1 ? '' : 's'} left`;
  const minutes = Math.max(1, Math.floor(diff / 60_000));
  return `${minutes} min left`;
}

interface LedgerCountdownProps {
  targetLedger: number;
  currentLedger: number;
  avgCloseSeconds: number;
}

function formatLedgerDuration(totalSeconds: number): string {
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const parts: string[] = [];
  if (days > 0) parts.push(`${days} day${days === 1 ? '' : 's'}`);
  if (hours > 0) parts.push(`${hours} hour${hours === 1 ? '' : 's'}`);
  if (minutes > 0 || parts.length === 0) {
    parts.push(`${minutes} min${minutes === 1 ? '' : 's'}`);
  }
  return parts.join(' ');
}

function LedgerCountdown({ targetLedger, currentLedger, avgCloseSeconds }: LedgerCountdownProps) {
  const [mounted, setMounted] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setMounted(true);
    setNow(Date.now());
    const interval = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(interval);
  }, []);

  if (!mounted) {
    return <span className="text-gray-400">—</span>;
  }

  if (currentLedger >= targetLedger) {
    return <span className="text-gray-700">Deadline passed</span>;
  }

  const remainingLedgers = targetLedger - currentLedger;
  const remainingSeconds = remainingLedgers * avgCloseSeconds;
  const label = formatLedgerDuration(remainingSeconds);

  return (
    <span
      className="text-gray-700"
      title={`Approximately ${label} remaining (${remainingLedgers} ledgers × ${avgCloseSeconds}s)`}
    >
      ~{label} left
    </span>
  );
}

function StatusBadge({ status }: { status: PolicyStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[status]}`}
    >
      <span aria-hidden="true">●</span>
      {STATUS_LABELS[status]}
    </span>
  );
}

function OpenClaimIndicator({ count }: { count: number }) {
  if (count <= 0) return <span className="text-gray-400">—</span>;
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-blue-300 bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-800">
      <span aria-hidden="true">⚑</span>
      {count} open claim{count === 1 ? '' : 's'}
    </span>
  );
}

/**
 * SkeletonRow — placeholder matching a single policy list row.
 * Dimensions mirror the loaded row so layout does not shift (CLS-safe).
 * Shimmer is disabled for users who prefer reduced motion.
 */
function SkeletonRow() {
  return (
    <div
      className="rounded-lg border border-gray-200 p-4 motion-safe:animate-pulse"
      aria-hidden="true"
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="h-4 w-1/3 rounded bg-gray-200" />
        <div className="h-5 w-20 rounded-full bg-gray-200" />
      </div>
      <div className="mb-2 h-3 w-2/3 rounded bg-gray-200" />
      <div className="h-3 w-1/2 rounded bg-gray-200" />
    </div>
  );
}

function PolicySkeletonList({ count = 3 }: { count?: number }) {
  return (
    <div className="mt-6 space-y-3" role="status" aria-label="Loading policies">
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonRow key={i} />
      ))}
    </div>
  );
}

/**
 * BatchPolicyImport — enterprise-only CSV bulk policy import (issue #2015).
 * Enterprise admins upload a CSV of policies; rows are parsed and validated
 * (required fields, formats, duplicates) before any policy is created, and a
 * per-row success/failure report is shown afterwards.
 */
interface BatchImportRow {
  row: number;
  policyNumber: string;
  type: string;
  asset: string;
  coverage: string;
  currency: string;
  decimals: string;
  expiresAt: string;
  owner: string;
}

interface BatchImportResult {
  row: number;
  policyNumber: string;
  ok: boolean;
  message: string;
}

const BATCH_IMPORT_COLUMNS = [
  'policyNumber',
  'type',
  'asset',
  'coverage',
  'currency',
  'decimals',
  'expiresAt',
  'owner',
] as const;

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      cells.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current);
  return cells.map((c) => c.trim());
}

function parseBatchCsv(text: string): { rows: BatchImportRow[]; errors: BatchImportResult[] } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const rows: BatchImportRow[] = [];
  const errors: BatchImportResult[] = [];
  if (lines.length === 0) {
    errors.push({ row: 0, policyNumber: '', ok: false, message: 'CSV is empty.' });
    return { rows, errors };
  }
  const header = parseCsvLine(lines[0]);
  const missing = BATCH_IMPORT_COLUMNS.filter((c) => !header.includes(c));
  if (missing.length > 0) {
    errors.push({
      row: 1,
      policyNumber: '',
      ok: false,
      message: `Missing required column(s): ${missing.join(', ')}.`,
    });
    return { rows, errors };
  }
  const indexOf = (name: string) => header.indexOf(name);
  for (let i = 1; i < lines.length; i += 1) {
    const cells = parseCsvLine(lines[i]);
    const get = (name: string) => cells[indexOf(name)] ?? '';
    rows.push({
      row: i + 1,
      policyNumber: get('policyNumber'),
      type: get('type'),
      asset: get('asset'),
      coverage: get('coverage'),
      currency: get('currency'),
      decimals: get('decimals'),
      expiresAt: get('expiresAt'),
      owner: get('owner'),
    });
  }
  return { rows, errors };
}

function validateBatchRows(rows: BatchImportRow[]): BatchImportResult[] {
  const results: BatchImportResult[] = [];
  const seenNumbers = new Set<string>();
  for (const r of rows) {
    const problems: string[] = [];
    if (!r.policyNumber) problems.push('policyNumber is required');
    else if (seenNumbers.has(r.policyNumber)) problems.push('duplicate policyNumber');
    if (!TYPE_OPTIONS.includes(r.type as PolicyType)) {
      problems.push(`type must be one of ${TYPE_OPTIONS.join(', ')}`);
    }
    if (!r.asset) problems.push('asset is required');
    if (!r.coverage || !/^\d+$/.test(r.coverage)) {
      problems.push('coverage must be a non-negative integer (minor units)');
    }
    if (!r.currency) problems.push('currency is required');
    if (!/^\d+$/.test(r.decimals)) problems.push('decimals must be a non-negative integer');
    if (!r.expiresAt || Number.isNaN(new Date(r.expiresAt).getTime())) {
      problems.push('expiresAt must be a valid date');
    }
    if (!r.owner || !isValidStellarAddress(r.owner)) {
      problems.push('owner must be a valid Stellar address');
    }
    if (r.policyNumber) seenNumbers.add(r.policyNumber);
    results.push({
      row: r.row,
      policyNumber: r.policyNumber,
      ok: problems.length === 0,
      message: problems.length === 0 ? 'Valid' : problems.join('; '),
    });
  }
  return results;
}

interface BatchPolicyImportProps {
  isEnterpriseAdmin: boolean;
  onImported?: () => void;
}

function BatchPolicyImport({ isEnterpriseAdmin, onImported }: BatchPolicyImportProps) {
  const [fileName, setFileName] = useState<string | null>(null);
  const [results, setResults] = useState<BatchImportResult[] | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isEnterpriseAdmin) return null;

  const handleFile = async (file: File) => {
    setError(null);
    setResults(null);
    setFileName(file.name);
    const text = await file.text();
    const { rows, errors } = parseBatchCsv(text);
    if (errors.length > 0) {
      setResults(errors);
      return;
    }
    const validation = validateBatchRows(rows);
    const invalid = validation.filter((v) => !v.ok);
    if (invalid.length > 0) {
      setResults(validation);
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch('/api/admin/policies/batch-import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows }),
      });
      if (!response.ok) {
        throw new Error(`Import failed (${response.status})`);
      }
      const data = (await response.json()) as { results?: BatchImportResult[] };
      setResults(
        data.results ??
          validation.map((v) => ({ ...v, message: 'Created' })),
      );
      onImported?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setSubmitting(false);
    }
  };

  const successCount = results?.filter((r) => r.ok).length ?? 0;
  const failureCount = results?.filter((r) => !r.ok).length ?? 0;

  return (
    <section
      className="mt-6 rounded-lg border border-indigo-200 bg-indigo-50 p-4"
      aria-label="Batch policy import"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-indigo-900">Batch policy import</h2>
          <p className="text-xs text-indigo-700">
            Enterprise admins can upload a CSV to bulk-create policies for their workforce.
            Required columns: {BATCH_IMPORT_COLUMNS.join(', ')}.
          </p>
        </div>
        <label className="inline-flex cursor-pointer items-center rounded-md border border-indigo-300 bg-white px-3 py-1.5 text-sm font-medium text-indigo-800 hover:bg-indigo-100">
          {submitting ? 'Importing…' : 'Upload CSV'}
          <input
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            disabled={submitting}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFile(file);
              e.target.value = '';
            }}
          />
        </label>
      </div>
      {fileName && (
        <p className="mt-2 text-xs text-indigo-700">Selected file: {fileName}</p>
      )}
      {error && (
        <p className="mt-2 text-sm text-red-700" role="alert">
          {error}
        </p>
      )}
      {results && (
        <div className="mt-3">
          <p className="text-xs font-medium text-indigo-900">
            {successCount} succeeded, {failureCount} failed
          </p>
          <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto text-xs">
            {results.map((r) => (
              <li
                key={`${r.row}-${r.policyNumber}`}
                className={r.ok ? 'text-green-700' : 'text-red-700'}
              >
                Row {r.row}
                {r.policyNumber ? ` (${r.policyNumber})` : ''}: {r.message}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/**
 * TransferPolicyDialog — lets the current policyholder transfer ownership of a
 * policy to another Stellar address (issue #2013). Only the current owner may
 * initiate a transfer; invalid/zero addresses are rejected client-side before
 * the on-chain transfer request is submitted.
 */
interface TransferPolicyDialogProps {
  pol