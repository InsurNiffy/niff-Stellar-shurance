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
          className="inline-flex items-center rounded-full border border-purple-300 bg-purple-50 px-2 py-0.5 text-xs font-medium text-purple-800"
        >
          {label}
        </span>
      ))}
    </div>
  );
}

/**
 * LabelFilter — lets admins filter the policy list by a single internal label
 * for reporting purposes (issue #2021).
 */
function LabelFilter({
  labels,
  selected,
  onChange,
}: {
  labels: string[];
  selected: string | null;
  onChange: (label: string | null) => void;
}) {
  if (labels.length === 0) return null;
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <span className="text-xs font-medium text-gray-600">Filter by label:</span>
      <button
        type="button"
        onClick={() => onChange(null)}
        className={`rounded-full border px-2 py-0.5 text-xs font-medium ${
          selected === null
            ? 'border-gray-800 bg-gray-800 text-white'
            : 'border-gray-300 bg-white text-gray-700'
        }`}
      >
        All
      </button>
      {labels.map((label) => (
        <button
          key={label}
          type="button"
          onClick={() => onChange(label)}
          className={`rounded-full border px-2 py-0.5 text-xs font-medium ${
            selected === label
              ? 'border-purple-600 bg-purple-600 text-white'
              : 'border-purple-300 bg-purple-50 text-purple-800'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

interface PolicyRowProps {
  policy: Policy;
  locale: string;
}

function PolicyRow({ policy, locale }: PolicyRowProps) {
  return (
    <div className="rounded-lg border border-gray-200 p-4">
      <div className="mb-2 flex items-center justify-between gap-3">
        <Link
          href={`/${locale}/policies/${policy.id}`}
          className="text-sm font-semibold text-gray-900 hover:underline"
        >
          {policy.policyNumber}
        </Link>
        <StatusBadge status={policy.status} />
      </div>
      <div className="mb-1 text-sm text-gray-700">
        {TYPE_LABELS[policy.type]} · {policy.asset} · {policy.coverage}
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xs text-gray-600">
        <span>{formatCurrency(policy.coverage, policy.currency, policy.decimals, locale)}</span>
        <span>{formatCountdown(policy.expiresAt)}</span>
        <OpenClaimIndicator count={policy.openClaims} />
      </div>
      <PolicyLabels labels={policy.labels} />
    </div>
  );
}

export default function PoliciesPage() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const locale = pathname?.split('/')[1] ?? 'en';

  const [policies, setPolicies] = useState<Policy[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<PolicyStatus | null>(null);
  const [typeFilter, setTypeFilter] = useState<PolicyType | null>(null);
  const [labelFilter, setLabelFilter] = useState<string | null>(
    searchParams?.get('label') ?? null,
  );

  const fetchPolicies = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/policies');
      if (!res.ok) throw new Error(`Request failed with status ${res.status}`);
      const data: PoliciesResponse = await res.json();
      setPolicies(data.items ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load policies');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchPolicies();
  }, [fetchPolicies]);

  const availableLabels = useMemo(() => {
    const set = new Set<string>();
    for (const policy of policies) {
      for (const label of policy.labels ?? []) set.add(label);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [policies]);

  const handleLabelFilterChange = useCallback(
    (label: string | null) => {
      setLabelFilter(label);
      const params = new URLSearchParams(searchParams?.toString() ?? '');
      if (label) params.set('label', label);
      else params.delete('label');
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname);
    },
    [pathname, router, searchParams],
  );

  const filteredPolicies = useMemo(() => {
    return policies.filter((policy) => {
      if (statusFilter && policy.status !== statusFilter) return false;
      if (typeFilter && policy.type !== typeFilter) return false;
      if (labelFilter && !(policy.labels ?? []).includes(labelFilter)) return false;
      return true;
    });
  }, [policies, statusFilter, typeFilter, labelFilter]);

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="text-2xl font-bold text-gray-900">Policies</h1>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-gray-600">Status:</span>
        <button
          type="button"
          onClick={() => setStatusFilter(null)}
          className={`rounded-full border px-2 py-0.5 text-xs font-medium ${
            statusFilter === null
              ? 'border-gray-800 bg-gray-800 text-white'
              : 'border-gray-300 bg-white text-gray-700'
          }`}
        >
          All
        </button>
        {STATUS_OPTIONS.map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => setStatusFilter(status)}
            className={`rounded-full border px-2 py-0.5 text-xs font-medium ${
              statusFilter === status
                ? 'border-gray-800 bg-gray-800 text-white'
                : 'border-gray-300 bg-white text-gray-700'
            }`}
          >
            {STATUS_LABELS[status]}
          </button>
        ))}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-gray-600">Type:</span>
        <button
          type="button"
          onClick={() => setTypeFilter(null)}
          className={`rounded-full border px-2 py-0.5 text-xs font-medium ${
            typeFilter === null
              ? 'border-gray-800 bg-gray-800 text-white'
              : 'border-gray-300 bg-white text-gray-700'
          }`}
        >
          All
        </button>
        {TYPE_OPTIONS.map((type) => (
          <button
            key={type}
            type="button"
            onClick={() => setTypeFilter(type)}
            className={`rounded-full border px-2 py-0.5 text-xs font-medium ${
              typeFilter === type
                ? 'border-gray-800 bg-gray-800 text-white'
                : 'border-gray-300 bg-white text-gray-700'
            }`}
          >
            {TYPE_LABELS[type]}
          </button>
        ))}
      </div>

      <LabelFilter
        labels={availableLabels}
        selected={labelFilter}
        onChange={handleLabelFilterChange}
      />

      {loading ? (
        <PolicySkeletonList />
      ) : error ? (
        <div className="mt-6 rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      ) : filteredPolicies.length === 0 ? (
        <EmptyState message="No policies match the current filters." />
      ) : (
        <div className="mt-6 space-y-3">
          {filteredPolicies.map((policy) => (
            <PolicyRow key={policy.id} policy={policy} locale={locale} />
          ))}
        </div>
      )}
    </main>
  );
}
