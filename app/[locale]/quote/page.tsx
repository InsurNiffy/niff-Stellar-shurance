'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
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

  const calculate = useCallback((input: QuoteInput) => {
    setLoading(true);
    try {
      const rules = loadPricingRules();
      setResult(evaluatePricingRules(input, rules));
    } finally {
      setLoading(false);
    }
  }, []);

  return { result, loading, calculate };
}

/* ------------------------------------------------------------------ *
 * Lazy-loaded heavy sections (#2029)
 *
 * Non-critical, below-the-fold sections are deferred via next/dynamic
 * so the critical quote form renders immediately. Each deferred
 * component gets a lightweight skeleton fallback.
 * ------------------------------------------------------------------ */

function SectionSkeleton({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-label={`Loading ${label}`}
      className="animate-pulse rounded-lg border border-gray-200 p-4"
    >
      <div className="h-4 w-1/3 rounded bg-gray-200" />
      <div className="mt-3 h-3 w-full rounded bg-gray-100" />
      <div className="mt-2 h-3 w-2/3 rounded bg-gray-100" />
    </div>
  );
}

const PricingBreakdown = dynamic(
  () => import('./PricingBreakdown').then((mod) => mod.PricingBreakdown),
  {
    loading: () => <SectionSkeleton label="pricing breakdown" />,
    ssr: false,
  },
);

const CoverageDetailsStep = dynamic(
  () => import('./CoverageDetailsStep').then((mod) => mod.CoverageDetailsStep),
  {
    loading: () => <SectionSkeleton label="coverage details" />,
    ssr: false,
  },
);

const WalletSignStep = dynamic(
  () => import('./WalletSignStep').then((mod) => mod.WalletSignStep),
  {
    loading: () => <SectionSkeleton label="wallet sign" />,
    ssr: false,
  },
);

const PricingRulesEditor = dynamic(
  () => import('./PricingRulesEditor').then((mod) => mod.PricingRulesEditor),
  {
    loading: () => <SectionSkeleton label="pricing rules editor" />,
    ssr: false,
  },
);

export default function QuotePage() {
  const { draft, setDraft, restored, clearDraft } = useDraftPersistence({
    form: INITIAL_FORM,
    step: 'quote',
  });
  const { result, loading, calculate } = useQuote();
  const [errors, setErrors] = useState<string[]>([]);
  const [showRulesEditor, setShowRulesEditor] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const parsedInput = useMemo(() => parseForm(draft.form), [draft.form]);

  const updateField = useCallback(
    <K extends keyof FormState>(key: K, value: FormState[K]) => {
      setDraft((prev) => ({ ...prev, form: { ...prev.form, [key]: value } }));
    },
    [setDraft],
  );

  const handleSubmit = useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const parsed = quoteSchema.safeParse({
        policyType: draft.form.policyType,
        region: draft.form.region,
        coverageAmount:
          draft.form.coverageAmount === '' ? NaN : Number(draft.form.coverageAmount),
        riskScore: draft.form.riskScore === '' ? NaN : Number(draft.form.riskScore),
        age: draft.form.age === '' ? NaN : Number(draft.form.age),
      });
      if (!parsed.success) {
        setErrors(parsed.error.issues.map((issue) => issue.message));
        return;
      }
      setErrors([]);
      calculate(parsed.data);
    },
    [draft.form, calculate],
  );

  const goToStep = useCallback(
    (step: WizardStep) => {
      setDraft((prev) => ({ ...prev, step }));
    },
    [setDraft],
  );

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold">Get a quote</h1>
        <p className="mt-1 text-sm text-gray-600">
          Configure your coverage and get an instant premium estimate.
        </p>
      </header>

      <ol className="mb-6 flex gap-2 text-sm">
        {WIZARD_STEPS.map((step) => (
          <li
            key={step.id}
            className={
              step.id === draft.step
                ? 'font-semibold text-blue-600'
                : 'text-gray-500'
            }
          >
            {step.label}
          </li>
        ))}
      </ol>

      {restored && (
        <div className="mb-4 flex items-center justify-between rounded bg-blue-50 px-3 py-2 text-sm text-blue-700">
          <span>Draft restored from your last session.</span>
          <button type="button" onClick={clearDraft} className="underline">
            Clear draft
          </button>
        </div>
      )}

      {draft.step === 'quote' && (
        <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="policyType" className="block text-sm font-medium">
              Policy type
            </label>
            <select
              id="policyType"
              value={draft.form.policyType}
              onChange={(e) => updateField('policyType', e.target.value as PolicyType)}
              className="mt-1 w-full rounded border px-3 py-2"
            >
              {POLICY_TYPES.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="region" className="block text-sm font-medium">
              Region
            </label>
            <select
              id="region"
              value={draft.form.region}
              onChange={(e) =>
                updateField('region', e.target.value as (typeof REGIONS)[number])
              }
              className="mt-1 w-full rounded border px-3 py-2"
            >
              {REGIONS.map((region) => (
                <option key={region} value={region}>
                  {region}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="coverageAmount" className="block text-sm font-medium">
              Coverage amount (USD)
            </label>
            <input
              id="coverageAmount"
              type="number"
              inputMode="decimal"
              value={draft.form.coverageAmount}
              onChange={(e) => updateField('coverageAmount', e.target.value)}
              className="mt-1 w-full rounded border px-3 py-2"
            />
          </div>

          <div>
            <label htmlFor="riskScore" className="block text-sm font-medium">
              Risk score (0-100)
            </label>
            <input
              id="riskScore"
              type="number"
              inputMode="numeric"
              value={draft.form.riskScore}
              onChange={(e) => updateField('riskScore', e.target.value)}
              className="mt-1 w-full rounded border px-3 py-2"
            />
          </div>

          <div>
            <label htmlFor="age" className="block text-sm font-medium">
              Age
            </label>
            <input
              id="age"
              type="number"
              inputMode="numeric"
              value={draft.form.age}
              onChange={(e) => updateField('age', e.target.value)}
              className="mt-1 w-full rounded border px-3 py-2"
            />
          </div>

          {errors.length > 0 && (
            <ul className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">
              {errors.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          )}

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={loading}
              className="rounded bg-blue-600 px-4 py-2 text-white disabled:opacity-50"
            >
              {loading ? 'Calculating…' : 'Calculate premium'}
            </button>
            <button
              type="button"
              onClick={() => setShowRulesEditor((prev) => !prev)}
              className="text-sm text-blue-600 underline"
            >
              {showRulesEditor ? 'Hide pricing rules' : 'Configure pricing rules'}
            </button>
          </div>

          {showRulesEditor && <PricingRulesEditor />}

          {result && (
            <section className="mt-6 rounded-lg border p-4">
              <h2 className="text-lg font-semibold">
                Estimated premium:{' '}
                {formatPremium(result.premium, result.currency)}
              </h2>
              <PricingBreakdown breakdown={result.breakdown} currency={result.currency} />
              <div className="mt-4 flex gap-3">
                <button
                  type="button"
                  onClick={() => goToStep('coverage')}
                  className="rounded bg-blue-600 px-4 py-2 text-white"
                >
                  Continue to coverage
                </button>
              </div>
            </section>
          )}
        </form>
      )}

      {draft.step === 'coverage' && (
        <CoverageDetailsStep
          input={parsedInput}
          onBack={() => goToStep('quote')}
          onNext={() => goToStep('sign')}
        />
      )}

      {draft.step === 'sign' && (
        <WalletSignStep
          input={parsedInput}
          onBack={() => goToStep('coverage')}
        />
      )}

      <footer className="mt-8 text-sm text-gray-500">
        <Link href="/" className="underline">
          Back to home
        </Link>
      </footer>
    </main>
  );
}
