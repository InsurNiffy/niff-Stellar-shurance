'use client';

import { useTranslations } from 'next-intl';

export type PolicyStatus = 'Active' | 'Expired' | 'Terminated';

export const POLICY_STATUSES: PolicyStatus[] = ['Active', 'Expired', 'Terminated'];

export type PolicyView = 'list' | 'history';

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
  labels?: string[];
  selectedLabel?: string | null;
  onLabelChange?: (label: string | null) => void;
  view?: PolicyView;
  onViewChange?: (view: PolicyView) => void;
  onPageReset?: () => void;
}

export function PolicyFilters({
  status,
  onChange,
  labels = [],
  selectedLabel = null,
  onLabelChange,
  view = 'list',
  onViewChange,
  onPageReset,
}: PolicyFiltersProps) {
  const t = useTranslations('policies');

  const options: Array<PolicyStatus | 'All'> = ['All', ...POLICY_STATUSES];

  const handleSelect = (option: PolicyStatus | 'All') => {
    if (option !== status) {
      onPageReset?.();
    }
    onChange(option);
  };

  const views: Array<{ value: PolicyView; label: string }> = [
    { value: 'list', label: t('views.list') },
    { value: 'history', label: t('views.history') },
  ];

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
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

      {onLabelChange && labels.length > 0 && (
        <div
          role="group"
          aria-label={t('filters.labelLabel')}
          className="flex flex-wrap gap-2"
        >
          <button
            type="button"
            aria-pressed={selectedLabel === null}
            onClick={() => onLabelChange(null)}
            className={
              'rounded-full border px-4 py-1.5 text-sm font-medium transition-colors ' +
              (selectedLabel === null
                ? 'border-blue-600 bg-blue-600 text-white'
                : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50')
            }
          >
            {t('filters.allLabels')}
          </button>
          {labels.map((label) => {
            const isActive = selectedLabel === label;
            return (
              <button
                key={label}
                type="button"
                aria-pressed={isActive}
                onClick={() => onLabelChange(label)}
                className={
                  'rounded-full border px-4 py-1.5 text-sm font-medium transition-colors ' +
                  (isActive
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50')
                }
              >
                {label}
              </button>
            );
          })}
        </div>
      )}
      {onViewChange && (
        <div
          role="tablist"
          aria-label={t('views.label')}
          className="inline-flex rounded-lg border border-gray-300 bg-white p-0.5"
        >
          {views.map(({ value, label }) => {
            const isActive = view === value;
            return (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onViewChange(value)}
                className={
                  'rounded-md px-3 py-1 text-sm font-medium transition-colors ' +
                  (isActive
                    ? 'bg-blue-600 text-white'
                    : 'text-gray-700 hover:bg-gray-50')
                }
              >
                {label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
                }
              >
                {label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
