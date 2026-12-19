'use client';

import { useTranslations } from 'next-intl';

export type PolicyStatus = 'Active' | 'Expired' | 'Terminated';

export const POLICY_STATUSES: PolicyStatus[] = ['Active', 'Expired', 'Terminated'];

export type PolicyView = 'list' | 'history';

interface PolicyFiltersProps {
  status: PolicyStatus | 'All';
  onChange: (status: PolicyStatus | 'All') => void;
  view?: PolicyView;
  onViewChange?: (view: PolicyView) => void;
}

export function PolicyFilters({ status, onChange, view = 'list', onViewChange }: PolicyFiltersProps) {
  const t = useTranslations('policies');

  const options: Array<PolicyStatus | 'All'> = ['All', ...POLICY_STATUSES];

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
