'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Copy, Check, ExternalLink, ArrowRightLeft, History, Tag, X, Plus } from 'lucide-react';
import type { Policy, PolicyStatus } from './types';

const STELLAR_EXPLORER_BASE: Record<string, string> = {
  public: 'https://stellar.expert/explorer/public',
  testnet: 'https://stellar.expert/explorer/testnet',
  futurenet: 'https://stellar.expert/explorer/futurenet',
};

/**
 * Stellar text memos are limited to 28 bytes. IPFS CIDs (v0 base58 or v1
 * base32) are longer than that, so we encode the CID as a Stellar hash memo
 * (32-byte SHA-256 digest of the CID string) and expose the CID alongside it
 * for off-chain resolution.
 */
const STELLAR_TEXT_MEMO_MAX_BYTES = 28;
const STELLAR_HASH_MEMO_BYTES = 32;

const IPFS_CID_PATTERN = /^(Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{58,})$/;

/**
 * Policy grace period configuration (issue #2027).
 *
 * A grace period is the number of days after a policy's expiry during which
 * the policy is still considered active before it lapses. It is configurable
 * per product type and constrained to a 7–30 day range.
 */
export const GRACE_PERIOD_MIN_DAYS = 7;
export const GRACE_PERIOD_MAX_DAYS = 30;
export const DEFAULT_GRACE_PERIOD_DAYS = 7;

export type GracePeriodConfig = Record<string, number>;

/**
 * Clamp a configured grace period into the supported 7–30 day range.
 * Falls back to the default when the value is missing or not a finite number.
 */
export function normalizeGracePeriodDays(days: number | undefined | null): number {
  if (typeof days !== 'number' || !Number.isFinite(days)) {
    return DEFAULT_GRACE_PERIOD_DAYS;
  }
  const rounded = Math.round(days);
  if (rounded < GRACE_PERIOD_MIN_DAYS) return GRACE_PERIOD_MIN_DAYS;
  if (rounded > GRACE_PERIOD_MAX_DAYS) return GRACE_PERIOD_MAX_DAYS;
  return rounded;
}

/**
 * Resolve the grace period (in days) for a given product type from the
 * per-product-type configuration. Preserves existing behavior by falling back
 * to the default when no configuration is present for the product type.
 */
export function getGracePeriodDays(
  productType: string | undefined | null,
  config?: GracePeriodConfig,
): number {
  if (!productType || !config) return DEFAULT_GRACE_PERIOD_DAYS;
  return normalizeGracePeriodDays(config[productType]);
}

/**
 * Determine when a policy lapses, accounting for the configured grace period
 * for its product type. Returns the lapse timestamp (ms since epoch), or null
 * when the policy has no expiry.
 */
export function getPolicyLapseDate(
  policy: Pick<Policy, 'expiryDate'> & { productType?: string | null },
  config?: GracePeriodConfig,
): Date | null {
  if (!policy.expiryDate) return null;
  const expiry = new Date(policy.expiryDate);
  if (Number.isNaN(expiry.getTime())) return null;
  const graceDays = getGracePeriodDays(policy.productType, config);
  return new Date(expiry.getTime() + graceDays * 24 * 60 * 60 * 1000);
}

/**
 * Whether a policy has lapsed, i.e. the current time is past its expiry plus
 * the configured grace period for its product type.
 */
export function isPolicyLapsed(
  policy: Pick<Policy, 'expiryDate'> & { productType?: string | null },
  config?: GracePeriodConfig,
  now: Date = new Date(),
): boolean {
  const lapseDate = getPolicyLapseDate(policy, config);
  if (!lapseDate) return false;
  return now.getTime() > lapseDate.getTime();
}

export interface PolicyTermsMemo {
  /** Memo type to attach to the Stellar transaction. */
  type: 'text' | 'hash';
  /** Value to pass to the Stellar SDK (`memo.value`). */
  value: string;
  /** Original IPFS CID of the policy terms and conditions. */
  cid: string;
}

function utf8ByteLength(value: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(value).length;
  }
  return unescape(encodeURIComponent(value)).length;
}

/**
 * Build a Stellar memo that embeds the IPFS CID of a policy's terms and
 * conditions. Short CIDs that fit within the 28-byte text memo limit are
 * stored verbatim; longer CIDs are hashed into a 32-byte hash memo so the
 * on-chain memo always conforms to Stellar constraints.
 */
export function buildPolicyTermsMemo(cid: string): PolicyTermsMemo {
  const trimmed = cid.trim();
  if (!IPFS_CID_PATTERN.test(trimmed)) {
    throw new Error(`Invalid IPFS CID for policy terms: ${cid}`);
  }

  if (utf8ByteLength(trimmed) <= STELLAR_TEXT_MEMO_MAX_BYTES) {
    return { type: 'text', value: trimmed, cid: trimmed };
  }

  // Hash memo: 32-byte digest of the CID. Callers persist the CID off-chain
  // (e.g. in policy metadata) so the memo can be verified against it.
  const digest = sha256Hex(trimmed);
  return { type: 'hash', value: digest, cid: trimmed };
}

/**
 * Minimal synchronous SHA-256 (hex) used to derive a Stellar hash memo from
 * an IPFS CID. Kept local to avoid adding a dependency.
 */
function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
    0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
    0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
    0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
    0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
    0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c,
    0x1f83d9ab, 0x5be0cd19,
  ]);

  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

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

  let hex = '';
  for (let i = 0; i < H.length; i++) {
    hex += H[i].toString(16).padStart(8, '0');
  }
  return hex;
}

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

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
          aria-label={copied ? 'Copied' : 'Copy address'}
          className="text-muted-foreground hover:text-gray-900"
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
          className="text-muted-foreground hover:text-gray-900"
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

interface PolicyTransferProps {
  policyId: string;
  currentOwner: string;
  connectedAddress?: string;
  onTransfer?: (policyId: string, newOwner: string) => Promise<void> | void;
}

/**
 * Transfer policy ownership to another Stellar address.
 * Only the current policyholder may initiate a transfer.
 */
export function PolicyTransfer({
  policyId,
  currentOwner,
  connectedAddress,
  onTransfer,
}: PolicyTransferProps) {
  const [open, setOpen] = useState(false);
  const [recipient, setRecipient] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const isOwner = !!connectedAddress && connectedAddress === currentOwner;

  if (!isOwner) return null;

  const trimmed = recipient.trim();
  const isValidRecipient =
    isValidStellarAddress(trimmed) && trimmed !== currentOwner;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!isValidStellarAddress(trimmed)) {
      setError('Enter a valid Stellar address.');
      return;
    }
    if (trimmed === currentOwner) {
      setError('Recipient must differ from the current owner.');
      return;
    }
    setSubmitting(true);
    try {
      await onTransfer?.(policyId, trimmed);
      setSuccess(true);
      setOpen(false);
      setRecipient('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Transfer failed. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mt-3 border-t border-gray-100 pt-3">
      {success && (
        <p className="mb-2 text-xs text-green-700" role="status">
          Transfer submitted. Ownership will update once confirmed on-chain.
        </p>
      )}
      {!open ? (
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            setSuccess(false);
            setError(null);
          }}
          className="inline-flex items-center gap-1.5 rounded-md border border-gray-200 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
        >
          <ArrowRightLeft className="h-3.5 w-3.5" />
          Transfer policy
        </button>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-2">
          <label
            htmlFor={`transfer-recipient-${policyId}`}
            className="block text-xs font-medium text-gray-700"
          >
            New owner Stellar address
          </label>
          <input
            id={`transfer-recipient-${policyId}`}
            type="text"
            value={recipient}
            onChange={(e) => setRecipient(e.target.value)}
            placeholder="G..."
            spellCheck={false}
            autoComplete="off"
            disabled={submitting}
            className="w-full rounded-md border border-gray-300 px-2.5 py-1.5 font-mono text-xs text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
          {error && (
            <p className="text-xs text-red-700" role="alert">
              {error}
            </p>
          )}
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={submitting || !isValidRecipient}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? 'Transferring…' : 'Confirm transfer'}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setError(null);
              }}
              disabled={submitting}
              className="rounded-md border border-gray-200 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

interface PolicyCardProps
