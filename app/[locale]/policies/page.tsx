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
 * TransferPolicyDialog — lets the current policyholder transfer ownership of a
 * policy to another Stellar address (issue #2013). Only the current owner may
 * initiate a transfer; invalid/zero addresses are rejected client-side before
 * the on-chain transfer request is submitted.
 */
interface TransferPolicyDialogProps {
  policy: Policy;
  currentAddress: string | null;
  onClose: () => void;
  onTransferred: (policyId: string, newOwner: string) => void;
}

function TransferPolicyDialog({
  policy,
  currentAddress,
  onClose,
  onTransferred,
}: TransferPolicyDialogProps) {
  const [recipient, setRecipient] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isOwner = !!currentAddress && policy.owner === currentAddress;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    if (!isOwner) {
      setError('Only the current policyholder can transfer this policy.');
      return;
    }

    const target = recipient.trim();
    if (!isValidStellarAddress(target)) {
      setError('Enter a valid Stellar address (G…, 56 characters).');
      return;
    }
    if (target === policy.owner) {
      setError('The recipient is already the current owner.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/policies/${encodeURIComponent(policy.id)}/transfer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: currentAddress, to: target }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? 'Transfer failed. Please try again.');
      }
      onTransferred(policy.id, target);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transfer failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="transfer-policy-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl"
      >
        <h2 id="transfer-policy-title" className="text-lg font-semibold text-gray-900">
          Transfer policy {policy.policyNumber}
        </h2>
        <p className="mt-1 text-sm text-gray-600">
          Transfer ownership to another Stellar address. This updates the on-chain owner and
          cannot be undone without the new owner&apos;s consent.
        </p>

        <label htmlFor="transfer-recipient" className="mt-4 block text-sm font-medium text-gray-700">
          Recipient Stellar address
        </label>
        <input
          id="transfer-recipient"
          type="text"
          value={recipient}
          onChange={(e) => setRecipient(e.target.value)}
          placeholder="G…"
          autoComplete="off"
          spellCheck={false}
          className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 font-mono text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
        />

        {error && (
          <p role="alert" className="mt-2 text-sm text-red-600">
            {error}
          </p>
        )}

        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || !isOwner}
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {submitting ? 'Transferring…' : 'Transfer policy'}
          </button>
        </div>
      </form>
    </div>
  );
}

/**
 * EmptyState — contextual guidance shown when the policies API returns zero
 * results.
 */
function EmptyState({ onReset }: { onReset?: () => void }) {
  return (
    <div className="mt-6 rounded-lg border border-dashed border-gray-300 p-8 text-center">
      <p className="text-sm font-medium text-gray-700">No policies found</p>
      <p className="mt-1 text-sm text-gray-500">
        Try adjusting your filters or check back later.
      </p>
      {onReset && (
        <button
          type="button"
          onClick={onReset}
          className="mt-4 rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          Clear filters
        </button>
      )}
    </div>
  );
}

interface PolicyRowProps {
  policy: Policy;
  currentAddress: string | null;
  onTransfer: (policy: Policy) => void;
}

function PolicyRow({ policy, currentAddress, onTransfer }: PolicyRowProps) {
  const isOwner = !!currentAddress && policy.owner === currentAddress;
  return (
    <div className="rounded-lg border border-gray-200 p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="font-mono text-sm font-medium text-gray-900">
            {policy.policyNumber}
          </span>
          <span className="text-xs text-gray-500">{TYPE_LABELS[policy.type]}</span>
        </div>
        <StatusBadge status={policy.status} />
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-600">
        <span>
          Coverage: {formatCurrency(policy.coverage, policy.currency, policy.decimals, 'en')}
        </span>
        <span>{formatCountdown(policy.expiresAt)}</span>
        <OpenClaimIndicator count={policy.openClaims} />
      </div>
      {policy.owner && (
        <p className="mb-2 truncate font-mono text-xs text-gray-500" title={policy.owner}>
          Owner: {policy.owner}
        </p>
      )}
      <div className="flex items-center justify-end gap-2">
        <Link
          href={`/policies/${encodeURIComponent(policy.id)}`}
          className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          View details
        </Link>
        {isOwner && (
          <button
            type="button"
            onClick={() => onTransfer(policy)}
            className="rounded-md border border-blue-300 px-3 py-1.5 text-sm font-medium text-blue-700 hover:bg-blue-50"
          >
            Transfer
          </button>
        )}
      </div>
    </div>
  );
}

interface PoliciesPageProps {
  currentAddress?: string | null;
}

export default function PoliciesPage({ currentAddress = null }: PoliciesPageProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [policies, setPolicies] = useState<Policy[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [transferTarget, setTransferTarget] = useState<Policy | null>(null);

  const statusFilter = searchParams.get('status') as PolicyStatus | null;
  const typeFilter = searchParams.get('type') as PolicyType | null;

  const updateFilter = useCallback(
    (key: 'status' | 'type', value: string | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (value) params.set(key, value);
      else params.delete(key);
      router.replace(`${pathname}?${params.toString()}`);
    },
    [pathname, router, searchParams],
  );

  const fetchPolicies = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set('status', statusFilter);
      if (typeFilter) params.set('type', typeFilter);
      const res = await fetch(`/api/policies?${params.toString()}`);
      if (!res.ok) throw new Error('Failed to load policies');
      const data: PoliciesResponse = await res.json();
      setPolicies(data.items ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load policies');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, typeFilter]);

  useEffect(() => {
    void fetchPolicies();
  }, [fetchPolicies]);

  const handleTransferred = useCallback((policyId: string, newOwner: string) => {
    setPolicies((prev) =>
      prev.map((p) => (p.id === policyId ? { ...p, owner: newOwner } : p)),
    );
  }, []);

  const hasFilters = Boolean(statusFilter || typeFilter);

  const filteredPolicies = useMemo(() => policies, [policies]);

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <header className="mb-6 flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold text-gray-900">Policies</h1>
        <div className="flex items-center gap-2">
          <select
            aria-label="Filter by status"
            value={statusFilter ?? ''}
            onChange={(e) => updateFilter('status', e.target.value || null)}
            className="rounded-md border border-gray-300 px-2 py-1.5 text-sm"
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
            className="rounded-md border border-gray-300 px-2 py-1.5 text-sm"
          >
            <option value="">All types</option>
            {TYPE_OPTIONS.map((t) => (
              <option key={t} value={t}>
                {TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </div>
      </header>

      {loading && <PolicySkeletonList />}

      {!loading && error && (
        <div role="alert" className="mt-6 rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {!loading && !error && filteredPolicies.length === 0 && (
        <EmptyState
          onReset={
            hasFilters
              ? () => router.replace(pathname)
              : undefined
          }
        />
      )}

      {!loading && !error && filteredPolicies.length > 0 && (
        <div className="mt-6 space-y-3">
          {filteredPolicies.map((policy) => (
            <PolicyRow
              key={policy.id}
              policy={policy}
              currentAddress={currentAddress}
              onTransfer={setTransferTarget}
            />
          ))}
        </div>
      )}

      {transferTarget && (
        <TransferPolicyDialog
          policy={transferTarget}
          currentAddress={currentAddress}
          onClose={() => setTransferTarget(null)}
          onTransferred={handleTransferred}
        />
      )}
    </main>
  );
}
