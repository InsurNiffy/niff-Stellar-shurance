'use client';

import { useTranslations } from 'next-intl';

export type PolicyStatus = 'Active' | 'Expired' | 'Terminated';

export const POLICY_STATUSES: PolicyStatus[] = ['Active', 'Expired', 'Terminated'];

export const GRACE_PERIOD_MIN_DAYS = 7;
export const GRACE_PERIOD_MAX_DAYS = 30;
export const DEFAULT_GRACE_PERIOD_DAYS = 7;

export type GracePeriodConfig = Record<string, number>;

export function clampGracePeriodDays(days: number): number {
  if (!Number.isFinite(days)) return DEFAULT_GRACE_PERIOD_DAYS;
  return Math.min(GRACE_PERIOD_MAX_DAYS, Math.max(GRACE_PERIOD_MIN_DAYS, Math.round(days)));
}

export function getGracePeriodDays(
  config: GracePeriodConfig | undefined,
  productType: string,
): number {
  const configured = config?.[productType];
  if (configured === undefined) return DEFAULT_GRACE_PERIOD_DAYS;
  return clampGracePeriodDays(configured);
}

export function isPolicyLapsed(
  expiresAt: Date | string,
  productType: string,
  config?: GracePeriodConfig,
  now: Date = new Date(),
): boolean {
  const expiry = expiresAt instanceof Date ? expiresAt : new Date(expiresAt);
  const graceDays = getGracePeriodDays(config, productType);
  const lapseAt = new Date(expiry.getTime() + graceDays * 24 * 60 * 60 * 1000);
  return now.getTime() > lapseAt.getTime();
}

interface PolicyFiltersProps {
  status: PolicyStatus | 'All';
  onChange: (status: PolicyStatus | 'All') => void;
}

export function PolicyFilters({ status, onChange }: PolicyFiltersProps) {
  const t = useTranslations('policies');

  const options: Array<PolicyStatus | 'All'> = ['All', ...POLICY_STATUSES];

  return (
    <div
      role="group"
      aria-label={t('filters.statusLabel')}
      className="flex flex-wrap gap-2"
    >
      {options.map((option) => {
        const isActive = status === option;
        return (
          <button
            key={option}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange(option)}
            className={
              'rounded-full border px-4 py-1.5 text-sm font-medium transition-colors ' +
              (isActive
                ? 'border-blue-600 bg-blue-600 text-white'
                : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50')
            }
          >
            {option === 'All' ? t('filters.all') : t(`status.${option.toLowerCase()}`)}
          </button>
        );
      })}
    </div>
  );
}
