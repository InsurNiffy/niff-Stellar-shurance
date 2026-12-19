"use client";

import { useEffect, useMemo, useState } from "react";

export type ClaimStatus = "submitted" | "under_review" | "approved" | "rejected";

export interface Claim {
  id: string;
  policyNumber?: string;
  title?: string;
  status: ClaimStatus;
  updatedAt?: string;
}

const STATUS_META: Record<ClaimStatus, { label: string; className: string }> = {
  submitted: {
    label: "Submitted",
    className: "bg-blue-100 text-blue-800",
  },
  under_review: {
    label: "Under Review",
    className: "bg-amber-100 text-amber-800",
  },
  approved: {
    label: "Approved",
    className: "bg-green-100 text-green-800",
  },
  rejected: {
    label: "Rejected",
    className: "bg-red-100 text-red-800",
  },
};

const STATUS_ORDER: ClaimStatus[] = [
  "submitted",
  "under_review",
  "approved",
  "rejected",
];

function normalizeStatus(value: unknown): ClaimStatus {
  if (typeof value !== "string") return "submitted";
  const normalized = value.toLowerCase().replace(/[\s-]+/g, "_");
  if (normalized === "under_review" || normalized === "in_review") {
    return "under_review";
  }
  if (normalized === "approved" || normalized === "rejected") {
    return normalized;
  }
  return "submitted";
}

function normalizeClaim(raw: any): Claim | null {
  if (!raw || typeof raw !== "object") return null;
  const id = raw.id ?? raw.claimId ?? raw.claim_id;
  if (id === undefined || id === null) return null;
  return {
    id: String(id),
    policyNumber: raw.policyNumber ?? raw.policy_number,
    title: raw.title ?? raw.description ?? raw.claimType,
    status: normalizeStatus(raw.status),
    updatedAt: raw.updatedAt ?? raw.updated_at,
  };
}

function extractClaims(payload: any): Claim[] {
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.claims)
      ? payload.claims
      : Array.isArray(payload?.data)
        ? payload.data
        : [];
  return list.map(normalizeClaim).filter((c: Claim | null): c is Claim => c !== null);
}

export interface ClaimStatusTrackerProps {
  claimId: string;
  initialStatus?: ClaimStatus;
  pollIntervalMs?: number;
  endpoint?: string;
}

/**
 * Real-time claim status tracker for the claim detail page.
 * Displays submitted, under review, approved, or rejected and polls for
 * live updates so policyholders do not need to refresh manually.
 */
export function ClaimStatusTracker({
  claimId,
  initialStatus = "submitted",
  pollIntervalMs = 5000,
  endpoint,
}: ClaimStatusTrackerProps) {
  const [status, setStatus] = useState<ClaimStatus>(initialStatus);
  const [updatedAt, setUpdatedAt] = useState<string | undefined>(undefined);
  const [isLive, setIsLive] = useState(true);

  useEffect(() => {
    setStatus(initialStatus);
  }, [initialStatus]);

  useEffect(() => {
    if (!claimId) return;
    let cancelled = false;
    const url = endpoint ?? `/api/claims/${encodeURIComponent(claimId)}`;

    const fetchStatus = async () => {
      try {
        const res = await fetch(url, {
          headers: { Accept: "application/json" },
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = await res.json();
        const claim = normalizeClaim(data?.claim ?? data?.data ?? data);
        if (!cancelled && claim) {
          setStatus(claim.status);
          setUpdatedAt(claim.updatedAt);
          setIsLive(true);
        }
      } catch {
        if (!cancelled) setIsLive(false);
      }
    };

    fetchStatus();
    const timer = setInterval(fetchStatus, pollIntervalMs);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [claimId, endpoint, pollIntervalMs]);

  const meta = STATUS_META[status];
  const currentIndex = STATUS_ORDER.indexOf(status);

  return (
    <section
      aria-label="Claim status tracker"
      className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm"
    >
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-base font-semibold text-gray-900">Claim Status</h2>
        <span
          className={`inline-flex items-center gap-1 text-xs font-medium ${
            isLive ? "text-green-600" : "text-gray-400"
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              isLive ? "animate-pulse bg-green-500" : "bg-gray-400"
            }`}
            aria-hidden="true"
          />
          {isLive ? "Live" : "Reconnecting…"}
        </span>
      </div>

      <div className="mb-4">
        <span
          className={`inline-flex rounded-full px-3 py-1 text-sm font-medium ${meta.className}`}
          role="status"
          aria-live="polite"
        >
          {meta.label}
        </span>
        {updatedAt && (
          <p className="mt-2 text-xs text-gray-500">
            Last updated: {new Date(updatedAt).toLocaleString()}
          </p>
        )}
      </div>

      <ol className="flex items-center gap-2" aria-label="Claim progress">
        {STATUS_ORDER.map((step, index) => {
          const isReached = index <= currentIndex;
          const isCurrent = step === status;
          return (
            <li key={step} className="flex flex-1 items-center gap-2">
              <span
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                  isCurrent
                    ? "bg-blue-600 ring-2 ring-blue-200"
                    : isReached
                      ? "bg-blue-500"
                      : "bg-gray-300"
                }`}
                aria-hidden="true"
              />
              <span
                className={`text-xs ${
                  isCurrent
                    ? "font-semibold text-gray-900"
                    : isReached
                      ? "text-gray-700"
                      : "text-gray-400"
                }`}
              >
                {STATUS_META[step].label}
              </span>
              {index < STATUS_ORDER.length - 1 && (
                <span
                  className={`h-px flex-1 ${
                    index < currentIndex ? "bg-blue-500" : "bg-gray-200"
                  }`}
                  aria-hidden="true"
                />
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export interface ClaimsBoardProps {
  claims?: Claim[];
  selectedClaimId?: string;
  pollIntervalMs?: number;
}

/**
 * Claims board with a live status tracker for the selected claim.
 */
export default function ClaimsBoard({
  claims = [],
  selectedClaimId,
  pollIntervalMs = 5000,
}: ClaimsBoardProps) {
  const [items, setItems] = useState<Claim[]>(claims);
  const [selectedId, setSelectedId] = useState<string | undefined>(
    selectedClaimId ?? claims[0]?.id,
  );

  useEffect(() => {
    setItems(claims);
    if (!selectedClaimId && claims.length > 0) {
      setSelectedId((prev) => prev ?? claims[0].id);
    }
  }, [claims, selectedClaimId]);

  useEffect(() => {
    if (selectedClaimId) setSelectedId(selectedClaimId);
  }, [selectedClaimId]);

  const selectedClaim = useMemo(
    () => items.find((c) => c.id === selectedId),
    [items, selectedId],
  );

  useEffect(() => {
    let cancelled = false;
    const fetchClaims = async () => {
      try {
        const res = await fetch("/api/claims", {
          headers: { Accept: "application/json" },
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = await res.json();
        const next = extractClaims(data);
        if (!cancelled && next.length > 0) {
          setItems(next);
          setSelectedId((prev) => prev ?? next[0].id);
        }
      } catch {
        // Keep last known claims on transient network errors.
      }
    };

    fetchClaims();
    const timer = setInterval(fetchClaims, pollIntervalMs);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [pollIntervalMs]);

  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <div className="rounded-lg border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-200 px-4 py-3">
          <h2 className="text-base font-semibold text-gray-900">Your Claims</h2>
        </div>
        {items.length === 0 ? (
          <p className="px-4 py-6 text-sm text-gray-500">No claims found.</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {items.map((claim) => {
              const meta = STATUS_META[claim.status];
              const isSelected = claim.id === selectedId;
              return (
                <li key={claim.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(claim.id)}
                    className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors ${
                      isSelected ? "bg-blue-50" : "hover:bg-gray-50"
                    }`}
                    aria-pressed={isSelected}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-gray-900">
                        {claim.title ?? `Claim ${claim.id}`}
                      </span>
                      {claim.policyNumber && (
                        <span className="block truncate text-xs text-gray-500">
                          Policy {claim.policyNumber}
                        </span>
                      )}
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${meta.className}`}
                    >
                      {meta.label}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div>
        {selectedClaim ? (
          <ClaimStatusTracker
            claimId={selectedClaim.id}
            initialStatus={selectedClaim.status}
            pollIntervalMs={pollIntervalMs}
          />
        ) : (
          <div className="rounded-lg border border-dashed border-gray-300 p-6 text-sm text-gray-500">
            Select a claim to view its live status.
          </div>
        )}
      </div>
    </div>
  );
}
