'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const LARGE_DATASET_THRESHOLD = 10000;
const POLL_INTERVAL_MS = 2000;

type ExportJobStatus = 'pending' | 'processing' | 'completed' | 'failed';

interface ExportJob {
  jobId: string;
  status: ExportJobStatus;
  downloadUrl?: string;
  error?: string;
}

interface Voter {
  id: string;
  name: string;
  email: string;
  status: string;
}

function toCsv(rows: Voter[]): string {
  const header = ['id', 'name', 'email', 'status'];
  const escape = (value: string) => `"${value.replace(/"/g, '""')}"`;
  const lines = rows.map((row) =>
    [row.id, row.name, row.email, row.status].map(escape).join(','),
  );
  return [header.join(','), ...lines].join('\n');
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export default function VotersPage() {
  const [voters, setVoters] = useState<Voter[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [exportJob, setExportJob] = useState<ExportJob | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch('/api/admin/governance/voters');
        if (!res.ok) throw new Error('Failed to load voters');
        const data = await res.json();
        if (!cancelled) setVoters(Array.isArray(data) ? data : data.voters ?? []);
      } catch (err) {
        if (!cancelled) setExportError(err instanceof Error ? err.message : 'Failed to load voters');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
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
      const res = await fetch(`/api/admin/governance/voters/export/${encodeURIComponent(jobId)}`);
      if (!res.ok) throw new Error('Failed to check export status');
      const job: ExportJob = await res.json();
      setExportJob(job);

      if (job.status === 'completed') {
        setExporting(false);
        if (job.downloadUrl) {
          const downloadRes = await fetch(job.downloadUrl);
          if (!downloadRes.ok) throw new Error('Failed to download export');
          const blob = await downloadRes.blob();
          triggerDownload(blob, 'voters-export.csv');
        }
        return;
      }

      if (job.status === 'failed') {
        setExporting(false);
        setExportError(job.error ?? 'Export failed');
        return;
      }

      pollTimer.current = setTimeout(() => pollExportJob(jobId), POLL_INTERVAL_MS);
    } catch (err) {
      setExporting(false);
      setExportError(err instanceof Error ? err.message : 'Export failed');
    }
  }, []);

  const handleExport = useCallback(async () => {
    setExportError(null);
    setExportJob(null);
    setExporting(true);

    try {
      if (voters.length <= LARGE_DATASET_THRESHOLD) {
        const blob = new Blob([toCsv(voters)], { type: 'text/csv;charset=utf-8;' });
        triggerDownload(blob, 'voters-export.csv');
        setExporting(false);
        return;
      }

      const res = await fetch('/api/admin/governance/voters/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ async: true }),
      });
      if (!res.ok) throw new Error('Failed to start export');
      const job: ExportJob = await res.json();
      setExportJob(job);

      if (job.status === 'completed' && job.downloadUrl) {
        const downloadRes = await fetch(job.downloadUrl);
        if (!downloadRes.ok) throw new Error('Failed to download export');
        const blob = await downloadRes.blob();
        triggerDownload(blob, 'voters-export.csv');
        setExporting(false);
        return;
      }

      if (job.status === 'failed') {
        setExporting(false);
        setExportError(job.error ?? 'Export failed');
        return;
      }

      pollExportJob(job.jobId);
    } catch (err) {
      setExporting(false);
      setExportError(err instanceof Error ? err.message : 'Export failed');
    }
  }, [voters, pollExportJob]);

  return (
    <div className="p-6">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Voters</h1>
        <button
          type="button"
          onClick={handleExport}
          disabled={exporting || loading}
          className="rounded bg-blue-600 px-4 py-2 text-white disabled:opacity-50"
        >
          {exporting ? 'Exporting…' : 'Export CSV'}
        </button>
      </div>

      {exportError && (
        <div role="alert" className="mb-4 rounded bg-red-50 p-3 text-red-700">
          {exportError}
        </div>
      )}

      {exportJob && exportJob.status !== 'completed' && exportJob.status !== 'failed' && (
        <div className="mb-4 rounded bg-blue-50 p-3 text-blue-700">
          Export in progress (job {exportJob.jobId}) — status: {exportJob.status}
        </div>
      )}

      {loading ? (
        <p>Loading voters…</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b">
              <th className="py-2">Name</th>
              <th className="py-2">Email</th>
              <th className="py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {voters.map((voter) => (
              <tr key={voter.id} className="border-b">
                <td className="py-2">{voter.name}</td>
                <td className="py-2">{voter.email}</td>
                <td className="py-2">{voter.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
