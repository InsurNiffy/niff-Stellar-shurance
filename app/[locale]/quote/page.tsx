'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { z } from 'zod';

type PolicyType = 'auto' | 'home' | 'life' | 'health';

const POLICY_TYPES: { value: PolicyType; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'home', label: 'Home' },
  { value: 'life', label: 'Life' },
  { value: 'health', label: 'Health' },
];

const REGIONS = ['us-east', 'us-west', 'eu-central', 'ap-south'] as const;

const quoteSchema = z.object({
  policyType: z.enum(['auto', 'home', 'life', 'health']),
  region: z.enum(REGIONS),
  coverageAmount: z
    .number({ invalid_type_error: 'Coverage amount is required' })
    .positive('Coverage amount must be greater than zero')
    .max(10_000_000, 'Coverage amount is too large'),
  riskScore: z
    .number({ invalid_type_error: 'Risk score is required' })
    .min(0, 'Risk score must be between 0 and 100')
    .max(100, 'Risk score must be between 0 and 100'),
  age: z
    .number({ invalid_type_error: 'Age is required' })
    .int('Age must be a whole number')
    .min(18, 'You must be at least 18')
    .max(120, 'Please enter a valid age'),
});

type QuoteInput = z.infer<typeof quoteSchema>;

interface CoverageLine {
  label: string;
  amount: number;
}

interface QuoteResult {
  premium: number;
  currency: string;
  breakdown: CoverageLine[];
}

interface FormState {
  policyType: PolicyType;
  region: (typeof REGIONS)[number];
  coverageAmount: string;
  riskScore: string;
  age: string;
}

const INITIAL_FORM: FormState = {
  policyType: 'auto',
  region: 'us-east',
  coverageAmount: '',
  riskScore: '',
  age: '',
};

const DRAFT_KEY = 'purchase-wizard-draft';

/* ------------------------------------------------------------------ *
 * Configurable pricing rules engine (#2094)
 *
 * Product admins configure age brackets and region modifiers as data
 * (persisted in localStorage under PRICING_RULES_KEY) instead of
 * hardcoding pricing logic. The engine evaluates those rules against
 * quote inputs to produce a premium breakdown.
 * ------------------------------------------------------------------ */

const PRICING_RULES_KEY = 'pricing-rules-config';

interface AgeBracketRule {
  id: string;
  minAge: number;
  maxAge: number;
  /** Multiplier applied to the base premium for this bracket. */
  multiplier: number;
  label?: string;
}

interface RegionModifierRule {
  id: string;
  region: (typeof REGIONS)[number];
  /** Multiplier applied for this region. */
  multiplier: number;
  label?: string;
}

interface PricingRulesConfig {
  baseRatePerThousand: number;
  ageBrackets: AgeBracketRule[];
  regionModifiers: RegionModifierRule[];
}

const DEFAULT_PRICING_RULES: PricingRulesConfig = {
  baseRatePerThousand: 1.5,
  ageBrackets: [
    { id: 'age-18-25', minAge: 18, maxAge: 25, multiplier: 1.4, label: 'Age 18-25' },
    { id: 'age-26-40', minAge: 26, maxAge: 40, multiplier: 1.0, label: 'Age 26-40' },
    { id: 'age-41-60', minAge: 41, maxAge: 60, multiplier: 1.25, label: 'Age 41-60' },
    { id: 'age-61-120', minAge: 61, maxAge: 120, multiplier: 1.6, label: 'Age 61+' },
  ],
  regionModifiers: [
    { id: 'region-us-east', region: 'us-east', multiplier: 1.0, label: 'US East' },
    { id: 'region-us-west', region: 'us-west', multiplier: 1.1, label: 'US West' },
    { id: 'region-eu-central', region: 'eu-central', multiplier: 1.15, label: 'EU Central' },
    { id: 'region-ap-south', region: 'ap-south', multiplier: 0.9, label: 'AP South' },
  ],
};

function loadPricingRules(): PricingRulesConfig {
  try {
    const raw = window.localStorage.getItem(PRICING_RULES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PricingRulesConfig>;
      if (parsed && Array.isArray(parsed.ageBrackets) && Array.isArray(parsed.regionModifiers)) {
        return {
          baseRatePerThousand:
            typeof parsed.baseRatePerThousand === 'number'
              ? parsed.baseRatePerThousand
              : DEFAULT_PRICING_RULES.baseRatePerThousand,
          ageBrackets: parsed.ageBrackets,
          regionModifiers: parsed.regionModifiers,
        };
      }
    }
  } catch {
    /* ignore corrupt config */
  }
  return DEFAULT_PRICING_RULES;
}

function savePricingRules(config: PricingRulesConfig): void {
  try {
    window.localStorage.setItem(PRICING_RULES_KEY, JSON.stringify(config));
  } catch {
    /* storage may be unavailable */
  }
}

function evaluatePricingRules(input: QuoteInput, config: PricingRulesConfig): QuoteResult {
  const basePremium = (input.coverageAmount / 1000) * config.baseRatePerThousand;
  const breakdown: CoverageLine[] = [
    { label: 'Base premium', amount: basePremium },
  ];

  const ageRule = config.ageBrackets.find(
    (rule) => input.age >= rule.minAge && input.age <= rule.maxAge,
  );
  const ageMultiplier = ageRule?.multiplier ?? 1;
  const ageAdjustment = basePremium * (ageMultiplier - 1);
  breakdown.push({
    label: ageRule?.label ? `Age bracket (${ageRule.label})` : 'Age bracket',
    amount: ageAdjustment,
  });

  const regionRule = config.regionModifiers.find((rule) => rule.region === input.region);
  const regionMultiplier = regionRule?.multiplier ?? 1;
  const regionAdjustment = basePremium * (regionMultiplier - 1);
  breakdown.push({
    label: regionRule?.label ? `Region (${regionRule.label})` : 'Region modifier',
    amount: regionAdjustment,
  });

  const riskAdjustment = basePremium * (input.riskScore / 100) * 0.5;
  breakdown.push({ label: 'Risk adjustment', amount: riskAdjustment });

  const premium = basePremium + ageAdjustment + regionAdjustment + riskAdjustment;

  return {
    premium: Math.round(premium * 100) / 100,
    currency: 'USD',
    breakdown,
  };
}

type WizardStep = 'quote' | 'coverage' | 'sign';

const WIZARD_STEPS: { id: WizardStep; label: string }[] = [
  { id: 'quote', label: 'Quote review' },
  { id: 'coverage', label: 'Coverage details' },
  { id: 'sign', label: 'Wallet sign' },
];

interface DraftState {
  form: FormState;
  step: WizardStep;
}

function formatPremium(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

function parseForm(form: FormState): QuoteInput | null {
  const parsed = quoteSchema.safeParse({
    policyType: form.policyType,
    region: form.region,
    coverageAmount: form.coverageAmount === '' ? NaN : Number(form.coverageAmount),
    riskScore: form.riskScore === '' ? NaN : Number(form.riskScore),
    age: form.age === '' ? NaN : Number(form.age),
  });
  return parsed.success ? parsed.data : null;
}

function useDraftPersistence(initial: DraftState) {
  const [draft, setDraft] = useState<DraftState>(initial);
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<DraftState>;
        if (parsed && parsed.form) {
          setDraft({
            form: { ...initial.form, ...parsed.form },
            step: parsed.step ?? initial.step,
          });
          setRestored(true);
        }
      }
    } catch {
      /* ignore corrupt drafts */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch {
      /* storage may be unavailable */
    }
  }, [draft]);

  const clearDraft = useCallback(() => {
    try {
      window.localStorage.removeItem(DRAFT_KEY);
    } catch {
      /* ignore */
    }
    setRestored(false);
  }, []);

  return { draft, setDraft, restored, clearDraft };
}

function useQuote() {
  const [result, setResult] = useState<QuoteResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const requestId = useRef(0);

  const fetchQuote = useCallback(async (input: QuoteInput) => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    setStale(false);
    try {
      const res = await fetch('/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      if (!res.ok) {
        let message = 'We could not generate a quote. Please try again.';
        try {
          const body = (await res.json()) as { message?: string; error?: string };
          message = body.message ?? body.error ?? message;
        } catch {
          /* keep default message */
        }
        throw new Error(message);
      }
      const data = (await res.json()) as QuoteResult;
      if (id !== requestId.current) return;
      setResult(data);
    } catch (err) {
      if (id !== requestId.current) return;
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  const markStale = useCallback(() => {
    setStale(true);
  }, []);

  return { result, loading, error, stale, fetchQuote, markStale };
}

function useTransactionStatus(hash: string | null) {
  const [status, setStatus] = useState<'idle' | 'pending' | 'success' | 'failed'>('idle');

  useEffect(() => {
    if (!hash) {
      setStatus('idle');
      return;
    }
    let cancelled = false;
    setStatus('pending');
    const poll = async () => {
      try {
        const res = await fetch(`/tx/status/${encodeURIComponent(hash)}`);
        if (!res.ok) return;
        const body = (await res.json()) as { status?: string };
        if (cancelled) return;
        if (body.status === 'success') setStatus('success');
        else if (body.status === 'failed') setStatus('failed');
      } catch {
        /* keep polling */
      }
    };
    void poll();
    const timer = setInterval(poll, 3000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [hash]);

  return status;
}

interface WalletSignStepProps {
  quote: QuoteInput;
  onConfirmed: () => void;
}

function WalletSignStep({ quote, onConfirmed }: WalletSignStepProps) {
  const [xdr, setXdr] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const status = useTransactionStatus(txHash);

  useEffect(() => {
    if (status === 'success') onConfirmed();
  }, [status, onConfirmed]);

  const handleSign = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      let unsigned = xdr;
      if (!unsigned) {
        const buildRes = await fetch('/policies/build-transaction', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(quote),
        });
        if (!buildRes.ok) throw new Error('Could not build the transaction.');
        const built = (await buildRes.json()) as { xdr: string };
        unsigned = built.xdr;
        setXdr(unsigned);
      }
      const signed = await signTransaction(unsigned);
      const submitRes = await fetch('/tx/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ xdr: signed }),
      });
      if (!submitRes.ok) throw new Error('Transaction submission failed.');
      const submitted = (await submitRes.json()) as { hash: string };
      setTxHash(submitted.hash);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Signing failed.');
    } finally {
      setBusy(false);
    }
  }, [quote, xdr]);

  return (
    <div className="grid gap-3">
      <p className="text-sm text-gray-600">
        Sign the policy transaction with your wallet to complete the purchase.


/* … truncated 10501 chars — edit only what you need near the top … */
