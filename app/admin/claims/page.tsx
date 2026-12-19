"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const LARGE_EXPORT_THRESHOLD = 10000;
const POLL_INTERVAL_MS = 2000;

type ExportJobStatus = "pending" | "processing" | "completed" | "failed";

interface ExportJob {
  jobId: string;
  status: ExportJobStatus;
  downloadUrl?: string;
  error?: string;
}

interface ClaimRow {
  id: string;
  claimant: string;
  status: string;
  amount: number;
  createdAt: string;
}

function triggerCsvDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export default function AdminClaimsPage() {
  const [claims, setClaims] = useState<ClaimRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [exportJob, setExportJob] = useState<ExportJob | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadClaims() {
      try {
        const res = await fetch("/api/admin/claims");
        if (!res.ok) throw new Error("Failed to load claims");
        const data = await res.json();
        if (!cancelled) setClaims(Array.isArray(data) ? data : data.claims ?? []);
      } catch (err) {
        if (!cancelled) setExportError(err instanceof Error ? err.message : "Failed to load claims");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadClaims();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (pollTimer.current) clearTimeout(pollTimer.current);
    };
  }, []);

  const pollExportJob = useCallback(async (jobId: string) => {
    try {
      const res = await fetch(`/api/admin/claims/export/${encodeURIComponent(jobId)}`);
      if (!res.ok) throw new Error("Failed to check export status");
      const job: ExportJob = await res.json();
      setExportJob(job);

      if (job.status === "completed") {
        setExporting(false);
        if (job.downloadUrl) {
          const downloadRes = await fetch(job.downloadUrl);
          if (!downloadRes.ok) throw new Error("Failed to download export");
          const blob = await downloadRes.blob();
          triggerCsvDownload(blob, `claims-export-${jobId}.csv`);
        }
        return;
      }

      if (job.status === "failed") {
        setExporting(false);
        setExportError(job.error ?? "Export failed");
        return;
      }

      pollTimer.current = setTimeout(() => {
        pollExportJob(jobId);
      }, POLL_INTERVAL_MS);
    } catch (err) {
      setExporting(false);
      setExportError(err instanceof Error ? err.message : "Failed to check export status");
    }
  }, []);

  const handleExportCsv = useCallback(async () => {
    setExportError(null);
    setExportJob(null);
    setExporting(true);

    try {
      const isLargeDataset = claims.length > LARGE_EXPORT_THRESHOLD;
      const res = await fetch("/api/admin/claims/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ async: isLargeDataset }),
      });

      if (!res.ok) throw new Error("Failed to start export");

      const contentType = res.headers.get("content-type") ?? "";
      if (contentType.includes("text/csv")) {
        const blob = await res.blob();
        triggerCsvDownload(blob, "claims-export.csv");
        setExporting(false);
        return;
      }

      const job: ExportJob = await res.json();
      setExportJob(job);

      if (job.status === "completed" && job.downloadUrl) {
        const downloadRes = await fetch(job.downloadUrl);
        if (!downloadRes.ok) throw new Error("Failed to download export");
        const blob = await downloadRes.blob();
        triggerCsvDownload(blob, `claims-export-${job.jobId}.csv`);
        setExporting(false);
        return;
      }

      if (job.status === "failed") {
        setExporting(false);
        setExportError(job.error ?? "Export failed");
        return;
      }

      pollExportJob(job.jobId);
    } catch (err) {
      setExporting(false);
      setExportError(err instanceof Error ? err.message : "Failed to start export");
    }
  }, [claims.length, pollExportJob]);

  return (
    <main className="p-6">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Claims</h1>
        <button
          type="button"
          onClick={handleExportCsv}
          disabled={exporting || loading}
          className="rounded bg-blue-600 px-4 py-2 text-white disabled:opacity-50"
        >
          {exporting ? "Exporting…" : "Export CSV"}
        </button>
      </div>

      {exportJob && exportJob.status !== "completed" && exportJob.status !== "failed" && (
        <p className="mb-4 text-sm text-gray-600">
          Export job {exportJob.jobId} is {exportJob.status}…
        </p>
      )}

      {exportError && (
        <p className="mb-4 text-sm text-red-600" role="alert">
          {exportError}
        </p>
      )}

      {loading ? (
        <p>Loading claims…</p>
      ) : (
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b">
              <th className="py-2">ID</th>
              <th className="py-2">Claimant</th>
              <th className="py-2">Status</th>
              <th className="py-2">Amount</th>
              <th className="py-2">Created</th>
            </tr>
          </thead>
          <tbody>
            {claims.map((claim) => (
              <tr key={claim.id} className="border-b">
                <td className="py-2">{claim.id}</td>
                <td className="py-2">{claim.claimant}</td>
                <td className="py-2">{claim.status}</td>
                <td className="py-2">{claim.amount}</td>
                <td className="py-2">{claim.createdAt}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
