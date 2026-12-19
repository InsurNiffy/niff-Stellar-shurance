"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

interface Claim {
  id: string;
  title: string;
  status: string;
  createdAt: string;
}

export default function AdminClaimsPage() {
  const [claims, setClaims] = useState<Claim[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const grafanaUrl = process.env.NEXT_PUBLIC_GRAFANA_URL;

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

      {loading ? (
        <p className="text-sm text-gray-500">Loading claims…</p>
      ) : error ? (
        <p className="text-sm text-red-600">{error}</p>
      ) : claims.length === 0 ? (
        <p className="text-sm text-gray-500">No claims found.</p>
      ) : (
        <ul className="divide-y divide-gray-200 rounded-md border border-gray-200">
          {claims.map((claim) => (
            <li key={claim.id} className="flex items-center justify-between px-4 py-3">
              <div>
                <p className="font-medium">{claim.title}</p>
                <p className="text-xs text-gray-500">
                  {claim.status} · {new Date(claim.createdAt).toLocaleString()}
                </p>
              </div>
              <Link
                href={`/admin/claims/${claim.id}`}
                className="text-sm font-medium text-blue-600 hover:underline"
              >
                View
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
