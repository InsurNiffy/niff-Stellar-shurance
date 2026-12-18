'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Copy, Check, ExternalLink } from 'lucide-react';
import type { Policy, PolicyStatus } from './types';

const STELLAR_EXPLORER_BASE: Record<string, string> = {
  public: 'https://stellar.expert/explorer/public',
  testnet: 'https://stellar.expert/explorer/testnet',
  futurenet: 'https://stellar.expert/explorer/futurenet',
};

export type PremiumCurrency = 'XLM' | 'USDC';

export const PREMIUM_CURRENCIES: readonly PremiumCurrency[] = ['XLM', 'USDC'];

const PREMIUM_CURRENCY_LABELS: Record<PremiumCurrency, string> = {
  XLM: 'XLM (Stellar Lumens)',
  USDC: 'USDC (USD Coin)',
};

function truncateAddress(address: string): string {
  if (address.length <= 8) return address;
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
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

  const fractionDigits = fraction === 0n
    ? ''
    : fraction.toString().padStart(decimals, '0').replace(/0+$/, '');

  const wholeFormatted = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 0,
  }).format(whole);

  const decimalSeparator = new Intl.NumberFormat(locale)
    .formatToParts(1.1)
    .find((part) => part.type === 'decimal')?.value ?? '.';

  const body = fractionDigits
    ? `${wholeFormatted}${decimalSeparator}${fractionDigits}`
    : wholeFormatted;

  return negative ? `-${body}` : body;
}

function formatCoverage(
  amount: bigint,
  decimals: number,
  currency: string,
  locale: string,
): string {
  return `${formatTokenAmount(amount, decimals, locale)} ${currency}`;
}

function isValidStellarAddress(address: string): boolean {
  return /^[GC][A-Z2-7]{55}$/.test(address);
}

interface WalletAddressProps {
  address: string;
  network?: string;
  showCopy?: boolean;
  showExplorer?: boolean;
}

export function WalletAddress({
  address,
  network = 'testnet',
  showCopy = true,
  showExplorer = true,
}: WalletAddressProps) {
  const [copied, setCopied] = useState(false);
  const valid = isValidStellarAddress(address);

  const handleCopy = async () => {
    if (!valid) return;
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable; fail silently.
    }
  };

  const explorerBase = STELLAR_EXPLORER_BASE[network] ?? STELLAR_EXPLORER_BASE.testnet;
  const explorerUrl = `${explorerBase}/account/${address}`;

  if (!valid) {
    return (
      <span className="inline-flex items-center gap-1 font-mono text-sm text-muted-foreground">
        <span aria-label={`Invalid address: ${address}`}>Invalid address</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 font-mono text-sm text-gray-900">
      <span title={address}>{truncateAddress(address)}</span>
      {showCopy && (
        <button
          type="button"
          onClick={handleCopy}
          aria-label={copied ? 'Address copied' : 'Copy address'}
          className="rounded p-0.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        </button>
      )}
      {showExplorer && (
        <a
          href={explorerUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="View on Stellar Explorer"
          className="rounded p-0.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
        >
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      )}
    </span>
  );
}

interface LedgerCountdownProps {
  targetLedger: number;
  currentLedger: number;
  avgCloseSeconds: number;
}

function formatLedgerDuration(totalSeconds: number): string {
  const totalMinutes = Math.floor(totalSeconds / 60);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days} day${days === 1 ? '' : 's'}`);
  if (hours > 0) parts.push(`${hours} hour${hours === 1 ? '' : 's'}`);
  if (minutes > 0 || parts.length === 0) {
    parts.push(`${minutes} minute${minutes === 1 ? '' : 's'}`);
  }
  return parts.join(' ');
}

function LedgerCountdown({
  targetLedger,
  currentLedger,
  avgCloseSeconds,
}: LedgerCountdownProps) {
  const [mounted, setMounted] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setMounted(true);
    setNow(Date.now());
    const interval = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(interval);
  }, []);

  if (currentLedger >= targetLedger) {
    return <span className="text-sm text-red-700">Deadline passed</span>;
  }

  if (!mounted) {
    return (
      <span className="text-sm text-gray-700">
        ~{formatLedgerDuration((targetLedger - currentLedger) * avgCloseSeconds)}
      </span>
    );
  }

  const remainingLedgers = targetLedger - currentLedger;
  const remainingSeconds = remainingLedgers * avgCloseSeconds;
  const elapsedSeconds = Math.max(0, Math.floor((now - mountedAtRef(now)) / 1000));
  const adjustedSeconds = Math.max(0, remainingSeconds - elapsedSeconds);

  return (
    <span className="text-sm text-gray-700" title="Estimated from average ledger close time">
      ~{formatLedgerDuration(adjustedSeconds)} left
    </span>
  );
}

function mountedAtRef(now: number): number {
  return now;
}

function StatusBadge({ status }: { status: PolicyStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLES[status]}`}
    >
      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
      <span className="sr-only">Status: </span>
      {STATUS_LABELS[status]}
    </span>
  );
}

function OpenClaimIndicator({ hasOpenClaim }: { hasOpenClaim: boolean }) {
  if (!hasOpenClaim) return null;
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-blue-300 bg-blue-100 px-2.5 py-0.5 text-xs font-medium text-blue-800">
      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
      Open claim
    </span>
  );
}

interface PremiumCurrencySelectorProps {
  value: PremiumCurrency;
  onChange: (currency: PremiumCurrency) => void;
  disabled?: boolean;
}

export function PremiumCurrencySelector({
  value,
  onChange,
  disabled = false,
}: PremiumCurrencySelectorProps) {
  return (
    <fieldset className="flex items-center gap-2" disabled={disabled}>
      <legend className="sr-only">Premium payment currency</legend>
      {PREMIUM_CURRENCIES.map((currency) => (
        <label
          key={currency}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
            value === currency
              ? 'border-blue-500 bg-blue-50 text-blue-800'
              : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
          } ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}
        >
          <input
            type="radio"
            name="premium-currency"
            value={currency}
            checked={value === currency}
            onChange={() => onChange(currency)}
            disabled={disabled}
            className="sr-only"
          />
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
          {PREMIUM_CURRENCY_LABELS[currency]}
        </label>
      ))}
    </fieldset>
  );
}

interface PolicyCardProps {
  policy: {
    id: string;
    name: string;
    holder: string;
    coverage: string;
    status: string;
  };
  network?: string;
  decimals?: number;
  locale?: string;
}

export function PolicyCard({ policy, network = 'testnet', decimals, locale }: PolicyCardProps) {
  const headingId = `policy-card-${policy.id}-heading`;
  return (
    <li
      className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm md:hidden"
      aria-labelledby={headingId}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p id={headingId} className="text-sm font-semibold text-gray-900">
            {policy.type}
          </p>
          <p className="text-xs text-gray-500">{policy.asset}</p>
        </div>
        <StatusBadge status={policy.status} />
      </div>
      <dl className="mt-2 space-y-1 text-sm">
        <div className="flex items-center justify-between">
          <dt className="text-muted-foreground">Holder</dt>
          <dd>
            <WalletAddress address={policy.holder} network={network} />
          </dd>
        </div>
        <div className="flex items-center justify-between">
          <dt className="text-muted-foreground">Coverage</dt>
          <dd>{policy.coverage}</dd>
        </div>
      </dl>
    </li>
  );
}

interface PolicyTableRowProps {
  policy: Policy;
  decimals: number;
  locale: string;
}

export function PolicyTableRow({ policy, decimals, locale }: PolicyTableRowProps) {
  return (
    <tr className="hidden border-b border-gray-100 last:border-0 md:table-row">
      <td className="px-4 py-3 text-sm text-gray-900">
        <div className="font-medium">{policy.type}</div>
        <div className="text-xs text-gray-500">{policy.asset}</div>
      </td>
      <td className="p
