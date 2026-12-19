"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";

interface Claim {
  id: string;
  title: string;
  status: string;
  createdAt: string;
}

const DEFAULT_RETENTION_DAYS = 365;

function getRetentionDays(): number {
  const raw = process.env.NEXT_PUBLIC_DATA_RETENTION_DAYS;
  const parsed = raw ? Number.parseInt(raw, 10) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_RETENTION_DAYS;
}

export default function AdminClaimsPage() {
  const [claims, setClaims] = useState<Claim[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [purging, setPurging] = useState(false);
  const [purgeMessage, setPurgeMessage] = useState<string | null>(null);

  const grafanaUrl = process.env.NEXT_PUBLIC_GRAFANA_URL;
  const retentionDays = getRetentionDays();

  useEffect(() => {
    let cancelled = false;

    async function loadClaims() {
      try {
        const res = await fetch("/api/admin/claims");
        if (!res.ok) {
          throw new Error("Failed to load claims");
        }
        const data = await res.json();
        if (!cancelled) {
          setClaims(data.claims ?? data ?? []);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load claims");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadClaims();

    return () => {
      cancelled = true;
    };
  }, []);

  const expiredClaims = useMemo(() => {
    const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
    return claims.filter((claim) => new Date(claim.createdAt).getTime() < cutoff);
  }, [claims, retentionDays]);

  async function handlePurge() {
    if (expiredClaims.length === 0) {
      return;
    }
    const confirmed = window.confirm(
      `Purge ${expiredClaims.length} claim(s) older than ${retentionDays} days? This cannot be undone.`
    );
    if (!confirmed) {
      return;
    }
    setPurging(true);
    setPurgeMessage(null);
    try {
      const res = await fetch("/api/admin/claims/purge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          retentionDays,
          ids: expiredClaims.map((claim) => claim.id),
        }),
      });
      if (!res.ok) {
        throw new Error("Failed to purge expired claims");
      }
      const purgedIds = new Set(expiredClaims.map((claim) => claim.id));
      setClaims((prev) => prev.filter((claim) => !purgedIds.has(claim.id)));
      setPurgeMessage(`Purged ${purgedIds.size} claim(s) older than ${retentionDays} days.`);
    } catch (err) {
      setPurgeMessage(err instanceof Error ? err.message : "Failed to purge expired claims");
    } finally {
      setPurging(false);
    }
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Claims</h1>
        {grafanaUrl ? (
          <a
            href={grafanaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium hover:bg-gray-50"
          >
            Open Grafana Dashboard
          </a>
        ) : null}
      </div>

      <section className="mb-6 rounded-md border border-gray-200 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">Data retention policy</h2>
            <p className="text-xs text-gray-500">
              Records older than {retentionDays} days are eligible for purge.
            </p>
          </div>
          <button
            type="button"
            onClick={handlePurge}
            disabled={purging || loading || expiredClaims.length === 0}
            className="rounded-md border border-red-300 px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {purging
              ? "Purging…"
              : `Purge ${expiredClaims.length} expired claim(s)`}
          </button>
        </div>
        {purgeMessage ? (
          <p className="mt-3 text-xs text-gray-600">{purgeMessage}</p>
        ) : null}
      </section>

      {loading ? (
        <p className="text-sm text-gray-500">Loading claims…</p>
      ) : error ? (
        <p className="text-sm text-red-600">{error}</p>
      ) : claims.length === 0 ? (
        <p className="text-sm text-gray-500">No claims found.</p>
      ) : (
        <ul className="divide-y divide-gray-200 rounded-md border border-gray-200">
          {claims.map((claim) => {
            const expired = expiredClaims.some((c) => c.id === claim.id);
            return (
              <li key={claim.id} className="flex items-center justify-between px-4 py-3">
                <div>
                  <p className="font-medium">{claim.title}</p>
                  <p className="text-xs text-gray-500">
                    {claim.status} · {new Date(claim.createdAt).toLocaleString()}
                    {expired ? (
                      <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-medium text-red-700">
                        Expired
                      </span>
                    ) : null}
                  </p>
                </div>
                <Link
                  href={`/admin/claims/${claim.id}`}
                  className="text-sm font-medium text-blue-600 hover:underline"
                >
                  View
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
