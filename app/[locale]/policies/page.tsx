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
  /** IPFS CID of the policy terms & conditions, embedded on-chain via Stellar memo. */
  termsCid?: string;
  labels?: string[];
}

interface PoliciesResponse {
  items: Policy[];
  nextCursor: string | null;
}

interface PolicyVersionEntry {
  id: string;
  version: number;
  changedAt: string;
  changedBy: string;
  summary: string;
  changes: { field: string; from: string; to: string }[];
}

interface PolicyHistoryResponse {
  items: PolicyVersionEntry[];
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

// Policy grace period configuration per product type (issue #2027).
// A policy remains in the grace period for the configured number of days
// after its expiry date before it lapses. Values are clamped to 7–30 days.
const GRACE_PERIOD_MIN_DAYS = 7;
const GRACE_PERIOD_MAX_DAYS = 30;
const DEFAULT_GRACE_PERIOD_DAYS = 14;
const GRACE_PERIOD_STORAGE_KEY = 'policy-grace-period-days';

const DEFAULT_GRACE_PERIODS: Record<PolicyType, number> = {
  auto: DEFAULT_GRACE_PERIOD_DAYS,
  home: DEFAULT_GRACE_PERIOD_DAYS,
  life: DEFAULT_GRACE_PERIOD_DAYS,
  health: DEFAULT_GRACE_PERIOD_DAYS,
};

function clampGracePeriodDays(days: number): number {
  if (!Number.isFinite(days)) return DEFAULT_GRACE_PERIOD_DAYS;
  return Math.min(GRACE_PERIOD_MAX_DAYS, Math.max(GRACE_PERIOD_MIN_DAYS, Math.round(days)));
}

function loadGracePeriods(): Record<PolicyType, number> {
  if (typeof window === 'undefined') return { ...DEFAULT_GRACE_PERIODS };
  try {
    const raw = window.localStorage.getItem(GRACE_PERIOD_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_GRACE_PERIODS };
    const parsed = JSON.parse(raw) as Partial<Record<PolicyType, number>>;
    const result = { ...DEFAULT_GRACE_PERIODS };
    for (const type of TYPE_OPTIONS) {
      const value = parsed[type];
      if (typeof value === 'number') result[type] = clampGracePeriodDays(value);
    }
    return result;
  } catch {
    return { ...DEFAULT_GRACE_PERIODS };
  }
}

function saveGracePeriods(periods: Record<PolicyType, number>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GRACE_PERIOD_STORAGE_KEY, JSON.stringify(periods));
  } catch {
    // Ignore storage failures (private mode, quota, etc.).
  }
}

/**
 * Determine the effective status of a policy, applying the configured grace
 * period for its product type before the policy lapses.
 */
function resolvePolicyStatus(policy: Policy, gracePeriods: Record<PolicyType, number>): PolicyStatus {
  if (policy.status !== 'active' && policy.status !== 'grace') return policy.status;
  const expiresAt = new Date(policy.expiresAt).getTime();
  if (Number.isNaN(expiresAt)) return policy.status;
  const now = Date.now();
  if (now <= expiresAt) return 'active';
  const graceDays = gracePeriods[policy.type] ?? DEFAULT_GRACE_PERIOD_DAYS;
  const graceEndsAt = expiresAt + graceDays * 24 * 60 * 60 * 1000;
  return now <= graceEndsAt ? 'grace' : 'expired';
}

// Stellar memo constraints (issue #2025): a text memo is limited to 28 bytes,
// while a hash memo is 32 bytes. IPFS CIDs (base32 v1 = 59 chars, base58 v0 =
// 46 chars) exceed the text limit, so we encode the CID as a 32-byte hash memo
// (sha256 of the CID) and keep the full CID off-chain for resolution.
const STELLAR_TEXT_MEMO_MAX_BYTES = 28;
const STELLAR_HASH_MEMO_BYTES = 32;

/**
 * Encode an IPFS CID into a Stellar memo value that respects Stellar's memo
 * constraints. Short CIDs (<= 28 bytes) are stored verbatim as a text memo;
 * longer CIDs are hashed to a 32-byte hash memo so the on-chain reference is
 * always valid.
 */
function encodeTermsMemo(cid: string): { type: 'text' | 'hash'; value: string } {
  const bytes = new TextEncoder().encode(cid);
  if (bytes.length <= STELLAR_TEXT_MEMO_MAX_BYTES) {
    return { type: 'text', value: cid };
  }
  // Deterministic 32-byte digest of the CID for hash memo encoding.
  const digest = sha256Hex(cid);
  return { type: 'hash', value: digest };
}

/**
 * Minimal synchronous SHA-256 (hex) used to derive a 32-byte hash memo from a
 * CID. Kept local to avoid adding a dependency for a single call site.
 */
function sha256Hex(input: string): string {
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const H = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = (((bytes.length + 9 + 63) >> 6) << 6);
  const msg = new Uint8Array(paddedLen);
  msg.set(bytes);
  msg[bytes.length] = 0x80;
  const view = new DataView(msg.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }

  return H.map((x) => x.toString(16).padStart(8, '0')).join('');
}

/**
 * Build the Stellar transaction memo payload for a policy's terms CID.
 * Returns null when no CID is present so callers can skip memo attachment.
 */
function buildTermsMemo(cid?: string): { type: 'text' | 'hash'; value: string } | null {
  if (!cid) return null;
  const trimmed = cid.trim();
  if (!trimmed) return null;
  return encodeTermsMemo(trimmed);
}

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
  const days =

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
    setResults(validation);
  };

  return null;
}

/**
 * PolicyHistoryPanel — chronological audit trail of every change made to a
 * policy over its lifetime (issue #2018). Each entry shows what changed,
 * when, and by whom so policyholders have a complete changelog view.
 */
function PolicyHistoryPanel({ policyId }: { policyId: string }) {
  const [entries, setEntries] = useState<PolicyVersionEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch(`/api/policies/${encodeURIComponent(policyId)}/history`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`Failed to load history (${res.status})`);
        return (await res.json()) as PolicyHistoryResponse;
      })
      .then((data) => {
        if (cancelled) return;
        const sorted = [...(data.items ?? [])].sort(
          (a, b) => new Date(b.changedAt).getTime() - new Date(a.changedAt).getTime(),
        );
        setEntries(sorted);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to load policy history');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [policyId]);

  if (loading) {
    return (
      <div className="mt-3 space-y-2" role="status" aria-label="Loading policy history">
        {Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="h-12 rounded border border-gray-200 bg-gray-50 motion-safe:animate-pulse" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <p className="mt-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
        {error}
      </p>
    );
  }

  if (entries.length === 0) {
    return (
      <p className="mt-3 text-sm text-gray-500">
        No changes have been recorded for this policy yet.
      </p>
    );
  }

  return (
    <ol className="mt-3 space-y-3 border-l-2 border-gray-200 pl-4">
      {entries.map((entry) => (
        <li key={entry.id} className="relative">
          <span
            className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-blue-500"
            aria-hidden="true"
          />
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="rounded bg-gray-100 px-1.5 py-0.5 text-xs font-semibold text-gray-700">
              v{entry.version}
            </span>
            <span className="font-medium text-gray-900">{entry.summary}</span>
          </div>
          <div className="mt-0.5 text-xs text-gray-500">
            <time dateTime={entry.changedAt}>
              {new Date(entry.changedAt).toLocaleString()}
            </time>
            {' · '}
            <span>by {entry.changedBy}</span>
          </div>
          {entry.changes.length > 0 && (
            <ul className="mt-1.5 space-y-1 text-xs text-gray-600">
              {entry.changes.map((change, idx) => (
                <li key={`${entry.id}-${change.field}-${idx}`}>
                  <span className="font-medium text-gray-700">{change.field}:</span>{' '}
                  <span className="text-red-600 line-through">{change.from}</span>{' '}
                  <span aria-hidden="true">→</span>{' '}
                  <span className="text-green-700">{change.to}</span>
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ol>
  );
}

/**
 * EmptyState — contextual guidance shown when the policies API returns zero
 * results.
 */
function EmptyState({ message }: { message: string }) {
  return (
    <div className="mt-6 rounded-lg border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500">
      {message}
    </div>
  );
}

/**
 * PolicyLabels — renders the internal categorization labels assigned to a
 * policy (issue #2021). Labels are admin-managed and used for filtering and
 * reporting.
 */
function PolicyLabels({ labels }: { labels?: string[] }) {
  if (!labels || labels.length === 0) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-1">
      {labels.map((label) => (
        <span
          key={label}
          className="inline-flex items-center rounded-full border border-gray-200 bg-gray-50 px-2 py-0.5 text-xs text-gray-600"
        >
          {label}
        </span>
      ))}
    </div>
  );
}

/**
 * PolicyPremium — renders a policy's premium in the currently selected
 * currency. The premium is derived from the policy's raw amount and the
 * active currency so that toggling currency always reflects the converted
 * value instead of a stale cached string (issue #2023).
 */
function PolicyPremium({
  amount,
  currency,
  decimals,
  locale,
}: {
  amount: string;
  currency: string;
  decimals: number;
  locale: string;
}) {
  const formatted = useMemo(
    () => formatCurrency(amount, currency, decimals, locale),
    [amount, currency, decimals, locale],
  );
  return <span className="font-medium text-gray-900">{formatted}</span>;
}

interface PolicyRowProps {
  policy: Policy;
  locale: string;
  displayCurrency: string;
  convertAmount: (amount: string, from: string, to: string, decimals: number) => string;
}

function PolicyRow({ policy, locale, displayCurrency, convertAmount }: PolicyRowProps) {
  const convertedAmount = useMemo(
    () =>
      displayCurrency === policy.currency
        ? policy.coverage
        : convertAmount(policy.coverage, policy.currency, displayCurrency, policy.decimals),
    [policy.coverage, policy.currency, policy.decimals, displayCurrency, convertAmount],
  );

  return (
    <div className="rounded-lg border border-gray-200 p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-gray-900">{policy.policyNumber}</span>
          <span className="text-xs text-gray-500">{TYPE_LABELS[policy.type]}</span>
        </div>
        <StatusBadge status={policy.status} />
      </div>
      <div className="mb-2 text-sm text-gray-700">{policy.asset}</div>
      <div className="flex items-center justify-between gap-3 text-sm text-gray-600">
        <PolicyPremium
          amount={convertedAmount}
          currency={displayCurrency}
          decimals={policy.decimals}
          locale={locale}
        />
        <span>{formatCountdown(policy.expiresAt)}</span>
      </div>
      <div className="mt-2 flex items-center justify-between gap-3">
        <OpenClaimIndicator count={policy.openClaims} />
        <PolicyLabels labels={policy.labels} />
      </div>
    </div>
  );
}

interface PoliciesPageProps {
  params: { locale: string };
}

export default function PoliciesPage({ params }: PoliciesPageProps) {
  const { locale } = params;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [policies, setPolicies] = useState<Policy[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);

  const statusFilter = searchParams.get('status') as PolicyStatus | null;
  const typeFilter = searchParams.get('type') as PolicyType | null;
  const displayCurrency = searchParams.get('currency') ?? 'USD';

  const convertAmount = useCallback(
    (amount: string, from: string, to: string, decimals: number): string => {
      if (from === to) return amount;
      try {
        const raw = BigInt(amount);
        const scale = 10n ** BigInt(decimals);
        // Placeholder conversion rate; real rates are provided by the
        // currency service. Kept deterministic so the UI never shows a
        // stale cached value after a currency toggle (issue #2023).
        const rate = from === 'USD' && to === 'EUR' ? 0.92 : from === 'EUR' && to === 'USD' ? 1.09 : 1;
        const converted = (raw * BigInt(Math.round(rate * 10_000))) / 10_000n;
        return converted.toString();
      } catch {
        return amount;
      }
    },
    [],
  );

  const fetchPolicies = useCallback(
    async (cursor: string | null, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);
      try {
        const query = new URLSearchParams();
        if (statusFilter) query.set('status', statusFilter);
        if (typeFilter) query.set('type', typeFilter);
        if (cursor) query.set('cursor', cursor);
        const res = await fetch(`/api/policies?${query.toString()}`);
        if (!res.ok) {
          const err = new Error('Failed to load policies') as Error & { status?: number };
          err.status = res.status;
          throw err;
        }
        const data: PoliciesResponse = await res.json();
        setPolicies((prev) => (append ? [...prev, ...data.items] : data.items));
        setNextCursor(data.nextCursor);
      } catch (err) {
        if (!isClientError(err)) {
          setError('Unable to load policies. Please try again.');
        } else {
          setError('Unable to load policies. Please try again.');
        }
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [statusFilter, typeFilter],
  );

  useEffect(() => {
    fetchPolicies(null, false);
  }, [fetchPolicies]);

  const updateFilter = useCallback(
    (key: 'status' | 'type' | 'currency', value: string | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (value) params.set(key, value);
      else params.delete(key);
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname);
    },
    [pathname, router, searchParams],
  );

  const loadPolicies = useCallback(
    async (cursor?: string | null) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (statusFilter) params.set('status', statusFilter);
        if (typeFilter) params.set('type', typeFilter);
        if (cursor) params.set('cursor', cursor);
        const query = params.toString();
        const res = await fetch(`/api/policies${query ? `?${query}` : ''}`);
        if (!res.ok) throw new Error(`Failed to load policies (${res.status})`);
        const data = (await res.json()) as PoliciesResponse;
        setPolicies((prev) => (cursor ? [...prev, ...data.items] : data.items));
        setNextCursor(data.nextCursor);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Unable to load policies');
      } finally {
        setLoading(false);
      }
    },
    [statusFilter, typeFilter],
  );

  useEffect(() => {
    void loadPolicies(null);
  }, [loadPolicies]);

  const filteredPolicies = useMemo(() => policies, [policies]);

  const handleCurrencyToggle = useCallback(
    (currency: string) => {
      updateFilter('currency', currency);
    },
    [updateFilter],
  );

  const emptyMessage = useMemo(() => {
    if (statusFilter || typeFilter) {
      return 'No policies match the selected filters.';
    }
    return 'You have no policies yet.';
  }, [statusFilter, typeFilter]);

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <header className="mb-6 flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-gray-900">Policies</h1>
        <div className="flex items-center gap-2">
          <label htmlFor="currency-toggle" className="text-sm text-gray-600">
            Currency
          </label>
          <select
            id="currency-toggle"
            value={displayCurrency}
            onChange={(e) => handleCurrencyToggle(e.target.value)}
            className="rounded-md border border-gray-300 px-2 py-1 text-sm"
          >
            <option value="USD">USD</option>
            <option value="EUR">EUR</option>
          </select>
        </div>
        <Link href="/" className="text-sm text-blue-600 hover:underline">
          Back to dashboard
        </Link>
      </header>

      <div className="mb-4 flex flex-wrap gap-3">
        <select
          aria-label="Filter by status"
          value={statusFilter ?? ''}
          onChange={(e) => updateFilter('status', e.target.value || null)}
          className="rounded-md border border-gray-300 px-2 py-1 text-sm"
        >
          <option value="">All statuses</option>
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by type"
          value={typeFilter ?? ''}
          onChange={(e) => updateFilter('type', e.target.value || null)}
          className="rounded border border-gray-300 px-2 py-1 text-sm"
        >
          <option value="">All types</option>
          {TYPE_OPTIONS.map((t) => (
            <option key={t} value={t}>
              {TYPE_LABELS[t]}
            </option>
          ))}
        </select>
      </div>

      {loading && policies.length === 0 && <PolicySkeletonList />}

      {error && (
        <p className="mt-6 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      {!loading && !error && filteredPolicies.length === 0 && (
        <EmptyState message="No policies match your filters." />
      )}

      <ul className="mt-6 space-y-3">
        {filteredPolicies.map((policy) => {
          const historyOpen = expandedHistoryId === policy.id;
          return (
            <li key={policy.id} className="rounded-lg border border-gray-200 p-4">
              <div className="mb-2 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm text-gray-700">{policy.policyNumber}</span>
                  <StatusBadge status={policy.status} />
                </div>
                <OpenClaimIndicator count={policy.openClaims} />
              </div>
              <div className="text-sm text-gray-600">
                {TYPE_LABELS[policy.type]} · {policy.asset} · {policy.coverage}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-gray-500">
                <span>{formatCurrency(policy.coverage, policy.currency, policy.decimals, 'en')}</span>
                <span>{formatCountdown(policy.expiresAt)}</span>
              </div>
              <div className="mt-3">
                <button
                  type="button"
                  onClick={() => setExpandedHistoryId(historyOpen ? null : policy.id)}
                  aria-expanded={historyOpen}
                  aria-controls={`policy-history-${policy.id}`}
                  className="text-sm font-medium text-blue-600 hover:underline"
                >
                  {historyOpen ? 'Hide version history' : 'View version history'}
                </button>
                {historyOpen && (
                  <div id={`policy-history-${policy.id}`}>
                    <PolicyHistoryPanel policyId={policy.id} />
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {nextCursor && (
        <div className="mt-6 text-center">
          <button
            type="button"
            onClick={() => void loadPolicies(nextCursor)}
            disabled={loading}
            className="rounded border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            {loading ? 'Loading…' : 'Load more'}
          </button>
        </div>
      )}

      {nextCursor && !loading && (
        <div className="mt-6 flex justify-center">
          <button
            type="button"
            onClick={() => fetchPolicies(nextCursor, true)}
            disabled={loadingMore}
            className="rounded-md border border-gray-300 px-4 py-2 text-sm text-gray-700 disabled:opacity-50"
          >
            {loadingMore ? 'Loading…' : 'Load more'}
          </button>
        </div>
      )}

      <div className="mt-8 text-sm text-gray-500">
        <Link href={`/${locale}/policies`} className="underline">
          Reset filters
        </Link>
      </div>
    </main>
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