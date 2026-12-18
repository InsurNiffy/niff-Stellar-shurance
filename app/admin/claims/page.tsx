"use client";

import { useEffect, useMemo, useState } from "react";

type ClaimStatus =
  | "submitted"
  | "under_review"
  | "pending_documents"
  | "approved"
  | "rejected"
  | "paid";

interface ClaimStateTransition {
  status: ClaimStatus;
  enteredAt: string;
}

interface Claim {
  id: string;
  claimant: string;
  adjuster: string;
  status: ClaimStatus;
  stateHistory: ClaimStateTransition[];
}

const SLA_THRESHOLDS_HOURS: Record<ClaimStatus, number> = {
  submitted: 24,
  under_review: 72,
  pending_documents: 120,
  approved: 48,
  rejected: 24,
  paid: 24,
};

const STATUS_LABELS: Record<ClaimStatus, string> = {
  submitted: "Submitted",
  under_review: "Under review",
  pending_documents: "Pending documents",
  approved: "Approved",
  rejected: "Rejected",
  paid: "Paid",
};

function getCurrentStateEnteredAt(claim: Claim): string {
  const history = claim.stateHistory;
  if (history.length === 0) {
    return new Date().toISOString();
  }
  return history[history.length - 1].enteredAt;
}

function getTimeInStateHours(claim: Claim, now: number): number {
  const enteredAt = new Date(getCurrentStateEnteredAt(claim)).getTime();
  if (Number.isNaN(enteredAt)) {
    return 0;
  }
  return Math.max(0, (now - enteredAt) / (1000 * 60 * 60));
}

function isSlaBreached(claim: Claim, now: number): boolean {
  const threshold = SLA_THRESHOLDS_HOURS[claim.status];
  return getTimeInStateHours(claim, now) > threshold;
}

function formatDuration(hours: number): string {
  if (hours < 1) {
    return `${Math.round(hours * 60)}m`;
  }
  if (hours < 24) {
    return `${Math.floor(hours)}h ${Math.round((hours % 1) * 60)}m`;
  }
  const days = Math.floor(hours / 24);
  const remainingHours = Math.floor(hours % 24);
  return `${days}d ${remainingHours}h`;
}

function getClaimSubmittedAt(claim: Claim): string {
  const first = claim.stateHistory[0];
  return first ? first.enteredAt : getCurrentStateEnteredAt(claim);
}

function escapeCsvValue(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function buildClaimsCsv(claims: Claim[]): string {
  const header = [
    "Claim ID",
    "Claimant",
    "Adjuster",
    "Status",
    "Submitted At",
    "Current State Entered At",
  ];
  const rows = claims.map((claim) => [
    claim.id,
    claim.claimant,
    claim.adjuster,
    STATUS_LABELS[claim.status],
    getClaimSubmittedAt(claim),
    getCurrentStateEnteredAt(claim),
  ]);
  return [header, ...rows]
    .map((row) => row.map((cell) => escapeCsvValue(String(cell))).join(","))
    .join("\n");
}

const SAMPLE_CLAIMS: Claim[] = [
  {
    id: "CLM-2045-001",
    claimant: "A. Rivera",
    adjuster: "J. Okafor",
    status: "under_review",
    stateHistory: [
      { status: "submitted", enteredAt: "2025-01-02T09:00:00.000Z" },
      { status: "under_review", enteredAt: "2025-01-03T09:00:00.000Z" },
    ],
  },
  {
    id: "CLM-2045-002",
    claimant: "M. Chen",
    adjuster: "J. Okafor",
    status: "pending_documents",
    stateHistory: [
      { status: "submitted", enteredAt: "2025-01-01T12:00:00.000Z" },
      { status: "pending_documents", enteredAt: "2025-01-02T12:00:00.000Z" },
    ],
  },
  {
    id: "CLM-2045-003",
    claimant: "S. Patel",
    adjuster: "L. Nguyen",
    status: "approved",
    stateHistory: [
      { status: "submitted", enteredAt: "2025-01-04T08:00:00.000Z" },
      { status: "approved", enteredAt: "2025-01-05T08:00:00.000Z" },
    ],
  },
];

export default function AdminClaimsPage() {
  const [claims] = useState<Claim[]>(SAMPLE_CLAIMS);
  const [now, setNow] = useState<number>(() => Date.now());
  const [dismissedAlerts, setDismissedAlerts] = useState<Record<string, boolean>>({});
  const [exportStartDate, setExportStartDate] = useState<string>("");
  const [exportEndDate, setExportEndDate] = useState<string>("");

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
    const interval = setInterval(() => setNow(Date.now()), 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    void loadRevenue();
  }, [loadRevenue]);

  const breachedClaims = useMemo(
    () => claims.filter((claim) => isSlaBreached(claim, now)),
    [claims, now]
  );

  const activeAlerts = useMemo(
    () => breachedClaims.filter((claim) => !dismissedAlerts[claim.id]),
    [breachedClaims, dismissedAlerts]
  );

  const alertsByAdjuster = useMemo(() => {
    const grouped: Record<string, Claim[]> = {};
    for (const claim of activeAlerts) {
      if (!grouped[claim.adjuster]) {
        grouped[claim.adjuster] = [];
      }
      grouped[claim.adjuster].push(claim);
    }
    return grouped;
  }, [activeAlerts]);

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
      grouped[claim.adjuster].push(claim);
    }
    return grouped;
  }, [activeAlerts]);

  const handleExportCsv = () => {
    const startMs = exportStartDate
      ? new Date(`${exportStartDate}T00:00:00.000Z`).getTime()
      : null;
    const endMs = exportEndDate
      ? new Date(`${exportEndDate}T23:59:59.999Z`).getTime()
      : null;

    const matchingClaims = claims.filter((claim) => {
      const submittedMs = new Date(getClaimSubmittedAt(claim)).getTime();
      if (Number.isNaN(submittedMs)) {
        return false;
      }
      if (startMs !== null && submittedMs < startMs) {
        return false;
      }
      if (endMs !== null && submittedMs > endMs) {
        return false;
      }
      return true;
    });

    const csv = buildClaimsCsv(matchingClaims);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `claims-export-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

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
    <main className="mx-auto max-w-5xl p-6">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold">Claims SLA Tracking</h1>
        <p className="text-sm text-gray-600">
          Time-in-state is tracked per claim and adjusters are alerted when SLA
          thresholds are breached.
        </p>
      </header>

      <section
        aria-label="Export claims"
        className="mb-6 flex flex-wrap items-end gap-3 rounded-lg border border-gray-200 p-4"
      >
        <div className="flex flex-col">
          <label htmlFor="export-start-date" className="text-xs font-medium text-gray-700">
            Start date
          </label>
          <input
            id="export-start-date"
            type="date"
            value={exportStartDate}
            onChange={(event) => setExportStartDate(event.target.value)}
            className="rounded border border-gray-300 px-2 py-1 text-sm"
          />
        </div>
        <div className="flex flex-col">
          <label htmlFor="export-end-date" className="text-xs font-medium text-gray-700">
            End date
          </label>
          <input
            id="export-end-date"
            type="date"
            value={exportEndDate}
            onChange={(event) => setExportEndDate(event.target.value)}
            className="rounded border border-gray-300 px-2 py-1 text-sm"
          />
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          className="rounded bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
        >
          Export CSV
        </button>
      </section>

      {Object.keys(alertsByAdjuster).length > 0 && (
        <section
          aria-label="SLA breach alerts"
          className="mb-6 rounded-lg border border-red-300 bg-red-50 p-4"
        >
          <h2 className="mb-2 text-lg font-semibold text-red-800">
            SLA Breach Alerts
          </h2>
          <ul className="space-y-3">
            {Object.entries(alertsByAdjuster).map(([adjuster, adjusterClaims]) => (
              <li key={adjuster}>
                <p className="font-medium text-red-900">
                  Adjuster: {adjuster}
                </p>
                <ul className="ml-4 list-disc space-y-1 text-sm text-red-800">
                  {adjusterClaims.map((claim) => {
                    const hours = getTimeInStateHours(claim, now);
                    const threshold = SLA_THRESHOLDS_HOURS[claim.status];
                    return (
                      <li key={claim.id} className="flex items-center gap-2">
                        <span>
                          {claim.id} — {STATUS_LABELS[claim.status]} for{" "}
                          {formatDuration(hours)} (SLA {threshold}h)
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
