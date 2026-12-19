'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const LARGE_EXPORT_THRESHOLD = 10000;
const POLL_INTERVAL_MS = 2000;

type ExportJobStatus = 'pending' | 'processing' | 'completed' | 'failed';

interface ExportJob {
  jobId: string;
  status: ExportJobStatus;
  downloadUrl?: string;
  error?: string;
}

interface ExportTriggerResponse {
  jobId?: string;
  status?: ExportJobStatus;
  downloadUrl?: string;
  error?: string;
}

interface ExportStatusResponse {
  jobId: string;
  status: ExportJobStatus;
  downloadUrl?: string;
  error?: string;
}

export default function AdminGovernancePage() {
  const [recordCount, setRecordCount] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);
  const [job, setJob] = useState<ExportJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/admin/governance/export/count')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data && typeof data.count === 'number') {
          setRecordCount(data.count);
        }
      })
      .catch(() => {
        // Count is an optimization only; fall back to async path when unknown.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (pollTimer.current) clearTimeout(pollTimer.current);
    };
  }, []);

  const pollJob = useCallback((jobId: string) => {
    const tick = async () => {
      try {
        const res = await fetch(`/api/admin/governance/export/${encodeURIComponent(jobId)}`);
        if (!res.ok) {
          throw new Error(`Status check failed (${res.status})`);
        }
        const data: ExportStatusResponse = await res.json();
        setJob({ jobId, status: data.status, downloadUrl: data.downloadUrl, error: data.error });
        if (data.status === 'completed' || data.status === 'failed') {
          setExporting(false);
          if (data.status === 'failed') {
            setError(data.error ?? 'Export job failed');
          }
          return;
        }
        pollTimer.current = setTimeout(tick, POLL_INTERVAL_MS);
      } catch (err) {
        setExporting(false);
        setError(err instanceof Error ? err.message : 'Failed to check export status');
      }
    };
    pollTimer.current = setTimeout(tick, POLL_INTERVAL_MS);
  }, []);

  const handleExport = useCallback(async () => {
    setError(null);
    setJob(null);
    setExporting(true);

    const useAsync = recordCount === null || recordCount > LARGE_EXPORT_THRESHOLD;

    try {
      if (!useAsync) {
        // Preserve synchronous download for small datasets.
        const res = await fetch('/api/admin/governance/export', { method: 'GET' });
        if (!res.ok) {
          throw new Error(`Export failed (${res.status})`);
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'governance-export.csv';
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
        setExporting(false);
        return;
      }

      const res = await fetch('/api/admin/governance/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ async: true }),
      });
      if (!res.ok) {
        throw new Error(`Export request failed (${res.status})`);
      }
      const data: ExportTriggerResponse = await res.json();
      if (!data.jobId) {
        throw new Error('Export job was not created');
      }
      setJob({ jobId: data.jobId, status: data.status ?? 'pending' });
      pollJob(data.jobId);
    } catch (err) {
      setExporting(false);
      setError(err instanceof Error ? err.message : 'Export failed');
    }
  }, [recordCount, pollJob]);

  return (
    <main className="mx-auto max-w-4xl p-6">
      <h1 className="text-2xl font-semibold">Governance</h1>
      <p className="mt-2 text-sm text-gray-600">
        Export governance records as CSV. Large exports run asynchronously to avoid request timeouts.
      </p>

      <div className="mt-6 flex items-center gap-4">
        <button
          type="button"
          onClick={handleExport}
          disabled={exporting}
          className="rounded bg-black px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {exporting ? 'Exporting…' : 'Export CSV'}
        </button>
        {recordCount !== null && (
          <span className="text-sm text-gray-600">
            {recordCount.toLocaleString()} records
            {recordCount > LARGE_EXPORT_THRESHOLD ? ' (async export)' : ''}
          </span>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-4 text-sm text-red-600">
          {error}
        </p>
      )}

      {job && (
        <div className="mt-4 rounded border p-4 text-sm">
          <p>
            Job <span className="font-mono">{job.jobId}</span> — status:{' '}
            <span className="font-medium">{job.status}</span>
          </p>
          {job.status === 'completed' && job.downloadUrl && (
            <a
              href={job.downloadUrl}
              className="mt-2 inline-block rounded bg-black px-3 py-1.5 text-white"
              download
            >
              Download CSV
            </a>
          )}
        </div>
      )}
    </main>
  );
}
