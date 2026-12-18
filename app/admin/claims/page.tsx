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

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 60 * 1000);
    return () => clearInterval(interval);
  }, []);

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

  return (
    <main className="mx-auto max-w-5xl p-6">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold">Claims SLA Tracking</h1>
        <p className="text-sm text-gray-600">
          Time-in-state is tracked per claim and adjusters are alerted when SLA
          thresholds are breached.
        </p>
      </header>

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
                        <button
                          type="button"
                          className="rounded border border-red-400 px-2 py-0.5 text-xs"
                          onClick={() =>
                            setDismissedAlerts((prev) => ({
                              ...prev,
                              [claim.id]: true,
                            }))
                          }
                        >
                          Dismiss
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Claims">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b">
              <th className="py-2 pr-4">Claim</th>
              <th className="py-2 pr-4">Claimant</th>
              <th className="py-2 pr-4">Adjuster</th>
              <th className="py-2 pr-4">Status</th>
              <th className="py-2 pr-4">Time in state</th>
              <th className="py-2 pr-4">SLA</th>
            </tr>
          </thead>
          <tbody>
            {claims.map((claim) => {
              const hours = getTimeInStateHours(claim, now);
              const threshold = SLA_THRESHOLDS_HOURS[claim.status];
              const breached = isSlaBreached(claim, now);
              return (
                <tr key={claim.id} className="border-b">
                  <td className="py-2 pr-4 font-mono">{claim.id}</td>
                  <td className="py-2 pr-4">{claim.claimant}</td>
                  <td className="py-2 pr-4">{claim.adjuster}</td>
                  <td className="py-2 pr-4">{STATUS_LABELS[claim.status]}</td>
                  <td className="py-2 pr-4">{formatDuration(hours)}</td>
                  <td className="py-2 pr-4">
                    {breached ? (
                      <span className="rounded bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800">
                        Breached ({threshold}h)
                      </span>
                    ) : (
                      <span className="rounded bg-green-100 px-2 py-0.5 text-xs font-medium text-green-800">
                        Within SLA ({threshold}h)
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </main>
  );
}
