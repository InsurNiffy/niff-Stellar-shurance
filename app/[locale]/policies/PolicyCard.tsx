'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Copy, Check, ExternalLink, Tag, X, Plus } from 'lucide-react';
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

/**
 * Admin-configurable pricing rules for a product.
 * Rules are data-driven so product admins can adjust pricing without code changes.
 * When no rules are configured, the base premium is returned unchanged.
 */
export interface AgeBracketRule {
  /** Inclusive minimum age. */
  minAge: number;
  /** Inclusive maximum age. */
  maxAge: number;
  /** Multiplier applied to the base premium (e.g. 1.2 = +20%). */
  multiplier: number;
}

export interface RegionModifierRule {
  /** Region code (e.g. 'US', 'EU', 'APAC'). */
  region: string;
  /** Multiplier applied to the base premium (e.g. 0.9 = -10%). */
  multiplier: number;
}

export interface PricingRulesConfig {
  ageBrackets?: AgeBracketRule[];
  regionModifiers?: RegionModifierRule[];
}

/**
 * Compute the effective premium for a product given admin-configured pricing rules.
 * Applies the matching age bracket multiplier and region modifier multiplier.
 * Returns the base premium unchanged when no rules match or none are configured.
 */
export function computeEffectivePremium(
  basePremium: bigint,
  config: PricingRulesConfig | undefined,
  context: { age?: number; region?: string },
): bigint {
  if (!config) return basePremium;

  let multiplier = 1;

  if (context.age !== undefined && config.ageBrackets) {
    const bracket = config.ageBrackets.find(
      (rule) => context.age! >= rule.minAge && context.age! <= rule.maxAge,
    );
    if (bracket) multiplier *= bracket.multiplier;
  }

  if (context.region && config.regionModifiers) {
    const modifier = config.regionModifiers.find(
      (rule) => rule.region === context.region,
    );
    if (modifier) multiplier *= modifier.multiplier;
  }

  if (multiplier === 1) return basePremium;

  // Use integer math on minor units to avoid floating-point drift.
  const scaled = Math.round(multiplier * 1_000_000);
  return (basePremium * BigInt(scaled)) / 1_000_000n;
}

/**
 * Normalize a raw label string into a canonical tag value.
 * Labels are trimmed, lowercased, and internal whitespace collapsed to hyphens
 * so admins can filter consistently regardless of input casing.
 */
export function normalizePolicyLabel(label: string): string {
  return label.trim().toLowerCase().replace(/\s+/g, '-');
}

/**
 * Return a new label list with the given label added (deduplicated).
 */
export function addPolicyLabel(labels: string[] | undefined, label: string): string[] {
  const normalized = normalizePolicyLabel(label);
  const existing = labels ?? [];
  if (!normalized || existing.includes(normalized)) return existing;
  return [...existing, normalized];
}

/**
 * Return a new label list with the given label removed.
 */
export function removePolicyLabel(labels: string[] | undefined, label: string): string[] {
  const normalized = normalizePolicyLabel(label);
  return (labels ?? []).filter((existing) => existing !== normalized);
}

/**
 * Filter policies by an internal categorization label.
 * When no label is provided, all policies are returned unchanged.
 */
export function filterPoliciesByLabel<T extends { labels?: string[] }>(
  policies: T[],
  label: string | undefined,
): T[] {
  if (!label) return policies;
  const normalized = normalizePolicyLabel(label);
  if (!normalized) return policies;
  return policies.filter((policy) => (policy.labels ?? []).includes(normalized));
}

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

interface PolicyLabelsProps {
  labels?: string[];
  editable?: boolean;
  onChange?: (labels: string[]) => void;
}

/**
 * Renders a policy's internal categorization labels.
 * When `editable` is set (admin view), labels can be added and removed inline.
 */
export function PolicyLabels({ labels, editable = false, onChange }: PolicyLabelsProps) {
  const [draft, setDraft] = useState('');
  const current = labels ?? [];

  const handleAdd = () => {
    const next = addPolicyLabel(current, draft);
    if (next !== current) onChange?.(next);
    setDraft('');
  };

  const handleRemove = (label: string) => {
    onChange?.(removePolicyLabel(current, label));
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {current.map((label) => (
        <span
          key={label}
          className="inline-flex items-center gap-1 rounded-full border border-gray-200 bg-gray-50 px-2 py-0.5 text-xs font-medium text-gray-700"
        >
          <Tag className="h-3 w-3" />
          {label}
          {editable && (
            <button
              type="button"
              onClick={() => handleRemove(label)}
              aria-label={`Remove label ${label}`}
              className="rounded p-0.5 text-gray-500 hover:bg-gray-200 hover:text-gray-900"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </span>
      ))}
      {editable && (
        <span className="inline-flex items-center gap-1">
          <input
            type="text"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                handleAdd();
              }
            }}
            placeholder="Add label"
            aria-label="Add policy label"
            className="w-24 rounded border border-gray-200 px-1.5 py-0.5 text-xs text-gray-900"
          />
          <button
            type="button"
            onClick={handleAdd}
            aria-label="Add label"
            className="rounded p-0.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
          >
            <Plus className="h-3 w-3" />
          </button>
        </span>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: PolicyStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLES[status]}`}
    >
      <span aria

/* … truncated 1910 chars — edit only what you need near the top … */
