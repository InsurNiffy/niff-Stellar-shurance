'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import AdminRoleGuard from '@/components/admin/AdminRoleGuard';
import { api } from '@/lib/api';

type ClaimStatus = 'disputed' | 'resolved' | 'frozen';

interface DisputedClaim {
  id: string;
  claimant: string;
  amount: string;
  reason: string;
  status: ClaimStatus;
  createdAt: string;
}

type ClaimAction = 'resolve' | 'freeze';

interface RevenueEntry {
  id: string;
  productType: string;
  amount: number;
  date: string;
}

const STATUS_STYLES: Record<ClaimStatus, string> = {
  disputed: 'bg-amber-100 text-amber-800',
  resolved: 'bg-emerald-100 text-emerald-800',
  frozen: 'bg-slate-200 text-slate-700',
};

function toCsv(rows: RevenueEntry[]): string {
  const header = ['Product Type', 'Date', 'Amount'];
  const lines = rows.map((row) =>
    [row.productType, row.date, row.amount.toFixed(2)]
      .map((value) => `"${String(value).replace(/"/g, '""')}"`)
      .join(','),
  );
  return [header.join(','), ...lines].join('\n');
}

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function AdminClaimsPage() {
  const [claims, setClaims] = useState<DisputedClaim[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | ClaimStatus>('disputed');

  const [revenue, setRevenue] = useState<RevenueEntry[]>([]);
  const [revenueLoading, setRevenueLoading] = useState(true);
  const [revenueError, setRevenueError] = useState<string | null>(null);
  const [productType, setProductType] = useState<string>('all');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  const loadClaims = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.get<DisputedClaim[]>('/admin/claims');
      setClaims(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load disputed claims');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadRevenue = useCallback(async () => {
    setRevenueLoading(true);
    setRevenueError(null);
    try {
      const data = await api.get<RevenueEntry[]>('/admin/revenue');
      setRevenue(data);
    } catch (err) {
      setRevenueError(
        err instanceof Error ? err.message : 'Failed to load revenue report',
      );
    } finally {
      setRevenueLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadClaims();
  }, [loadClaims]);

  useEffect(() => {
    void loadRevenue();
  }, [loadRevenue]);

  const handleAction = useCallback(
    async (claim: DisputedClaim, action: ClaimAction) => {
      setPendingId(claim.id);
      setError(null);
      try {
        const updated = await api.post<DisputedClaim>(
          `/admin/claims/${claim.id}/${action}`,
          {},
        );
        setClaims((prev) =>
          prev.map((item) => (item.id === claim.id ? updated : item)),
        );
      } catch (err) {
        setError(
          err instanceof Error ? err.message : `Failed to ${action} claim`,
        );
      } finally {
        setPendingId(null);
      }
    },
    [],
  );

  const visibleClaims = useMemo(
    () =>
      filter === 'all'
        ? claims
        : claims.filter((claim) => claim.status === filter),
    [claims, filter],
  );

  const productTypes = useMemo(
    () => Array.from(new Set(revenue.map((entry) => entry.productType))).sort(),
    [revenue],
  );

  const filteredRevenue = useMemo(() => {
    return revenue.filter((entry) => {
      if (productType !== 'all' && entry.productType !== productType) {
        return false;
      }
      const entryDate = entry.date.slice(0, 10);
      if (startDate && entryDate < startDate) {
        return false;
      }
      if (endDate && entryDate > endDate) {
        return false;
      }
      return true;
    });
  }, [revenue, productType, startDate, endDate]);

  const revenueTotal = useMemo(
    () => filteredRevenue.reduce((sum, entry) => sum + entry.amount, 0),
    [filteredRevenue],
  );

  const handleExportCsv = useCallback(() => {
    downloadFile(
      'revenue-report.csv',
      toCsv(filteredRevenue),
      'text/csv;charset=utf-8;',
    );
  }, [filteredRevenue]);

  const handleExportJson = useCallback(() => {
    downloadFile(
      'revenue-report.json',
      JSON.stringify(filteredRevenue, null, 2),
      'application/json',
    );
  }, [filteredRevenue]);

  return (
    <AdminRoleGuard>
      <div className="space-y-6 p-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold">Disputed Claims</h1>
            <p className="text-sm text-slate-500">
              Review disputed claims and resolve or freeze them.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="claim-filter" className="text-sm text-slate-600">
              Status
            </label>
            <select
              id="claim-filter"
              value={filter}
              onChange={(event) =>
                setFilter(event.target.value as 'all' | ClaimStatus)
              }
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
            >
              <option value="all">All</option>
              <option value="disputed">Disputed</option>
              <option value="resolved">Resolved</option>
              <option value="frozen">Frozen</option>
            </select>
            <button
              type="button"
              onClick={() => void loadClaims()}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50"
            >
              Refresh
            </button>
          </div>
        </header>

        {error && (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        {loading ? (
          <p className="text-sm text-slate-500">Loading disputed claims…</p>
        ) : visibleClaims.length === 0 ? (
          <p className="text-sm text-slate-500">No claims match this filter.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Claimant</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleClaims.map((claim) => {
                  const busy = pendingId === claim.id;
                  return (
                    <tr key={claim.id}>
                      <td className="px-4 py-3 font-mono text-xs">
                        {claim.claimant}
                      </td>
                      <td className="px-4 py-3">{claim.amount}</td>
                      <td className="px-4 py-3">{claim.reason}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[claim.status]}`}
                        >
                          {claim.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-500">
                        {new Date(claim.createdAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            disabled={busy || claim.status === 'resolved'}
                            onClick={() => void handleAction(claim, 'resolve')}
                            className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            Resolve
                          </button>
                          <button
                            type="button"
                            disabled={busy || claim.status === 'frozen'}
                            onClick={() => void handleAction(claim, 'freeze')}
                            className="rounded-md bg-slate-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            Freeze
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <section className="space-y-4 rounded-lg border border-slate-200 p-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold">Revenue Report</h2>
              <p className="text-sm text-slate-500">
                Filter revenue by product type and date range, then export.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="revenue-product" className="text-sm text-slate-600">
                Product
              </label>
              <select
                id="revenue-product"
                value={productType}
                onChange={(event) => setProductType(event.target.value)}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
              >
                <option value="all">All</option>
                {productTypes.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
              <label htmlFor="revenue-start" className="text-sm text-slate-600">
                From
              </label>
              <input
                id="revenue-start"
                type="date"
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
              />
              <label htmlFor="revenue-end" className="text-sm text-slate-600">
                To
              </label>
              <input
                id="revenue-end"
                type="date"
                value={endDate}
                onChange={(event) => setEndDate(event.target.value)}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
              />
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filteredRevenue.length === 0}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Export CSV
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                disabled={filteredRevenue.length === 0}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Export JSON
              </button>
            </div>
          </div>

          {revenueError && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {revenueError}
            </div>
          )}

          {revenueLoading ? (
            <p className="text-sm text-slate-500">Loading revenue report…</p>
          ) : filteredRevenue.length === 0 ? (
            <p className="text-sm text-slate-500">
              No revenue entries match these filters.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Product Type</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRevenue.map((entry) => (
                    <tr key={entry.id}>
                      <td className="px-4 py-3">{entry.productType}</td>
                      <td className="px-4 py-3 text-slate-500">
                        {new Date(entry.date).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {entry.amount.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-50 font-medium">
                  <tr>
                    <td className="px-4 py-3" colSpan={2}>
                      Total
                    </td>
                    <td className="px-4 py-3 text-right">
                      {revenueTotal.toFixed(2)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>
      </div>
    </AdminRoleGuard>
  );
}
