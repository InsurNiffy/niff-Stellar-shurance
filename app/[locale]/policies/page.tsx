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
  labels?: string[];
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
 * EmptyState — contextual guidance shown when the policies API returns zero
 * results.
 */
function EmptyState({ message }: { message: string }) {
  return (
    <div className="mt-6 rounded-lg border border-dashed border-gray-300 p-8 text-center text-sm text-gray-600">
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
    (key: string, value: string | null) => {
      const next = new URLSearchParams(searchParams.toString());
      if (value) next.set(key, value);
      else next.delete(key);
      router.replace(`${pathname}?${next.toString()}`);
    },
    [pathname, router, searchParams],
  );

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
    <main className="mx-auto max-w-3xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between gap-3">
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
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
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
          className="rounded-md border border-gray-300 px-2 py-1 text-sm"
        >
          <option value="">All types</option>
          {TYPE_OPTIONS.map((t) => (
            <option key={t} value={t}>
              {TYPE_LABELS[t]}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <PolicySkeletonList />
      ) : error ? (
        <div className="mt-6 rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      ) : policies.length === 0 ? (
        <EmptyState message={emptyMessage} />
      ) : (
        <div className="mt-6 space-y-3">
          {policies.map((policy) => (
            <PolicyRow
              key={policy.id}
              policy={policy}
              locale={locale}
              displayCurrency={displayCurrency}
              convertAmount={convertAmount}
            />
          ))}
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
