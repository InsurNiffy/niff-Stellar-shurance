'use client';

import { useMemo, useState } from 'react';
import { AdminRoleGuard } from '@/components/admin/AdminRoleGuard';

type AuditAction = 'governance' | 'voter' | 'claim' | 'auth';

interface AuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: AuditAction;
  detail: string;
}

interface ExportJob {
  jobId: string;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  downloadUrl?: string;
  error?: string;
}

const AUDIT_LOG: AuditEntry[] = [
  { id: 'a1', timestamp: '2024-06-01T10:12:00Z', actor: 'admin.alice', action: 'governance', detail: 'Updated quorum to 60%' },
  { id: 'a2', timestamp: '2024-06-01T10:45:00Z', actor: 'admin.bob', action: 'voter', detail: 'Added voter GABC...XYZ' },
  { id: 'a3', timestamp: '2024-06-02T08:03:00Z', actor: 'admin.alice', action: 'claim', detail: 'Resolved claim #1042' },
  { id: 'a4', timestamp: '2024-06-02T09:20:00Z', actor: 'admin.carol', action: 'auth', detail: 'Failed admin login attempt' },
  { id: 'a5', timestamp: '2024-06-03T11:00:00Z', actor: 'admin.bob', action: 'governance', detail: 'Changed voting duration to 72h' },
  { id: 'a6', timestamp: '2024-06-03T12:30:00Z', actor: 'admin.alice', action: 'voter', detail: 'Removed voter GDEF...ABC' },
  { id: 'a7', timestamp: '2024-06-04T14:15:00Z', actor: 'admin.carol', action: 'claim', detail: 'Froze claim #1050' },
  { id: 'a8', timestamp: '2024-06-04T15:40:00Z', actor: 'admin.bob', action: 'governance', detail: 'Updated fee config' },
  { id: 'a9', timestamp: '2024-06-05T07:05:00Z', actor: 'admin.alice', action: 'auth', detail: 'Successful admin login' },
  { id: 'a10', timestamp: '2024-06-05T09:50:00Z', actor: 'admin.carol', action: 'voter', detail: 'Added voter GHIJ...KLM' },
  { id: 'a11', timestamp: '2024-06-06T10:10:00Z', actor: 'admin.bob', action: 'claim', detail: 'Resolved claim #1061' },
  { id: 'a12', timestamp: '2024-06-06T13:25:00Z', actor: 'admin.alice', action: 'governance', detail: 'Updated quorum to 65%' },
];

const PAGE_SIZE = 5;
const ACTIONS: AuditAction[] = ['governance', 'voter', 'claim', 'auth'];
const ASYNC_EXPORT_THRESHOLD = 10000;
const EXPORT_POLL_INTERVAL_MS = 2000;
const GRAFANA_DASHBOARD_URL =
  process.env.NEXT_PUBLIC_GRAFANA_DASHBOARD_URL ?? 'https://grafana.example.com/d/observability';

function escapeCsvValue(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

type ProductType = 'life' | 'health' | 'property' | 'travel';

interface RevenueRecord {
  id: string;
  date: string;
  productType: ProductType;
  amount: number;
}

const REVENUE_RECORDS: RevenueRecord[] = [
  { id: 'r1', date: '2024-06-01', productType: 'life', amount: 12500 },
  { id: 'r2', date: '2024-06-02', productType: 'health', amount: 8400 },
  { id: 'r3', date: '2024-06-03', productType: 'property', amount: 15200 },
  { id: 'r4', date: '2024-06-04', productType: 'travel', amount: 4300 },
  { id: 'r5', date: '2024-06-05', productType: 'life', amount: 9800 },
  { id: 'r6', date: '2024-06-06', productType: 'health', amount: 11200 },
  { id: 'r7', date: '2024-06-07', productType: 'property', amount: 7600 },
  { id: 'r8', date: '2024-06-08', productType: 'travel', amount: 5100 },
];

const PRODUCT_TYPES: ProductType[] = ['life', 'health', 'property', 'travel'];

export default function AdminAuditPage() {
  const [actionFilter, setActionFilter] = useState<AuditAction | 'all'>('all');
  const [actorFilter, setActorFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [productFilter, setProductFilter] = useState<ProductType | 'all'>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [exportJob, setExportJob] = useState<ExportJob | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const filtered = useMemo(() => {
    const actor = actorFilter.trim().toLowerCase();
    const query = searchQuery.trim().toLowerCase();
    const start = startDate ? new Date(`${startDate}T00:00:00`).getTime() : null;
    const end = endDate ? new Date(`${endDate}T23:59:59.999`).getTime() : null;
    return AUDIT_LOG.filter((entry) => {
      const matchesAction = actionFilter === 'all' || entry.action === actionFilter;
      const matchesActor = actor === '' || entry.actor.toLowerCase().includes(actor);
      const matchesQuery =
        query === '' ||
        entry.actor.toLowerCase().includes(query) ||
        entry.detail.toLowerCase().includes(query) ||
        entry.action.toLowerCase().includes(query);
      const ts = new Date(entry.timestamp).getTime();
      const matchesStart = start === null || ts >= start;
      const matchesEnd = end === null || ts <= end;
      return matchesAction && matchesActor && matchesQuery && matchesStart && matchesEnd;
    });
  }, [actionFilter, actorFilter, searchQuery, startDate, endDate]);

  const claimEntries = useMemo(
    () => filtered.filter((entry) => entry.action === 'claim'),
    [filtered],
  );

  const filteredRevenue = useMemo(() => {
    return REVENUE_RECORDS.filter((record) => {
      const matchesProduct = productFilter === 'all' || record.productType === productFilter;
      const matchesStart = startDate === '' || record.date >= startDate;
      const matchesEnd = endDate === '' || record.date <= endDate;
      return matchesProduct && matchesStart && matchesEnd;
    });
  }, [productFilter, startDate, endDate]);

  const revenueTotal = useMemo(
    () => filteredRevenue.reduce((sum, record) => sum + record.amount, 0),
    [filteredRevenue],
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageEntries = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const handleActionChange = (value: AuditAction | 'all') => {
    setActionFilter(value);
    setPage(1);
  };

  const handleActorChange = (value: string) => {
    setActorFilter(value);
    setPage(1);
  };

  const handleStartDateChange = (value: string) => {
    setStartDate(value);
    setPage(1);
  };

  const handleEndDateChange = (value: string) => {
    setEndDate(value);
    setPage(1);
  };

  const handleExportClaims = () => {
    const header = ['id', 'timestamp', 'actor', 'action', 'detail'];
    const rows = claimEntries.map((entry) => [
      entry.id,
      entry.timestamp,
      entry.actor,
      entry.action,
      entry.detail,
    ]);
    const csv = [header, ...rows]
      .map((row) => row.map((cell) => escapeCsvValue(String(cell))).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `claims-export-${startDate || 'all'}-to-${endDate || 'all'}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const pollExportJob = async (jobId: string) => {
    try {
      const response = await fetch(`/api/admin/audit/export/${encodeURIComponent(jobId)}`, {
        method: 'GET',
      });
      if (!response.ok) {
        throw new Error(`Export status request failed (${response.status})`);
      }
      const data = (await response.json()) as Partial<ExportJob>;
      const status = data.status ?? 'processing';
      setExportJob({
        jobId,
        status,
        downloadUrl: data.downloadUrl,
        error: data.error,
      });
      if (status === 'completed' || status === 'failed') {
        setIsExporting(false);
        if (status === 'failed') {
          setExportError(data.error ?? 'Export job failed');
        }
        return;
      }
      window.setTimeout(() => {
        void pollExportJob(jobId);
      }, EXPORT_POLL_INTERVAL_MS);
    } catch (err) {
      setIsExporting(false);
      setExportError(err instanceof Error ? err.message : 'Failed to check export status');
    }
  };

  const handleExport = async () => {
    setExportError(null);
    setIsExporting(true);
    try {
      const response = await fetch('/api/admin/audit/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: actionFilter,
          actor: actorFilter.trim(),
          async: filtered.length > ASYNC_EXPORT_THRESHOLD,
        }),
      });
      if (!response.ok) {
        throw new Error(`Export request failed (${response.status})`);
      }
      const data = (await response.json()) as Partial<ExportJob>;
      if (!data.jobId) {
        throw new Error('Export job was not created');
      }
      const job: ExportJob = {
        jobId: data.jobId,
        status: data.status ?? 'queued',
        downloadUrl: data.downloadUrl,
      };
      setExportJob(job);
      if (job.status === 'completed' || job.status === 'failed') {
        setIsExporting(false);
        if (job.status === 'failed') {
          setExportError(job.error ?? 'Export job failed');
        }
        return;
      }
      void pollExportJob(job.jobId);
    } catch (err) {
      setIsExporting(false);
      setExportError(err instanceof Error ? err.message : 'Failed to start export');
    }
  };

  return (
    <AdminRoleGuard>
      <div className="space-y-6 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-2xl font-semibold">Audit Log</h1>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExport}
              disabled={isExporting}
              className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              {isExporting ? 'Exporting…' : 'Export CSV'}
            </button>
            <button
              type="button"
              onClick={handleExportClaims}
              className="rounded border px-4 py-2 text-sm font-medium"
            >
              Export Claims
            </button>
          </div>
        </div>

        {exportError && (
          <div role="alert" className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">
            {exportError}
          </div>
        )}

        {exportJob && (
          <div className="rounded border bg-gray-50 p-3 text-sm">
            <span className="font-medium">Export job {exportJob.jobId}:</span>{' '}
            <span>{exportJob.status}</span>
            {exportJob.status === 'completed' && exportJob.downloadUrl && (
              <a
                href={exportJob.downloadUrl}
                className="ml-2 text-blue-600 underline"
                download
              >
                Download CSV
              </a>
            )}
          </div>
        )}

        <div className="flex flex-wrap gap-3">
          <select
            value={actionFilter}
            onChange={(e) => handleActionChange(e.target.value as AuditAction | 'all')}
            className="rounded border px-3 py-2 text-sm"
          >
            <option value="all">All actions</option>
            {ACTIONS.map((action) => (
              <option key={action} value={action}>
                {action}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={actorFilter}
            onChange={(e) => handleActorChange(e.target.value)}
            placeholder="Filter by actor"
            className="rounded border px-3 py-2 text-sm"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search"
            className="rounded border px-3 py-2 text-sm"
          />
          <input
            type="date"
            value={startDate}
            onChange={(e) => handleStartDateChange(e.target.value)}
            className="rounded border px-3 py-2 text-sm"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => handleEndDateChange(e.target.value)}
            className="rounded border px-3 py-2 text-sm"
          />
        </div>

        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b">
              <th className="py-2">Timestamp</th>
              <th className="py-2">Actor</th>
              <th className="py-2">Action</th>
              <th className="py-2">Detail</th>
            </tr>
          </thead>
          <tbody>
            {pageEntries.map((entry) => (
              <tr key={entry.id} className="border-b">
                <td className="py-2">{entry.timestamp}</td>
                <td className="py-2">{entry.actor}</td>
                <td className="py-2">{entry.action}</td>
                <td className="py-2">{entry.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={currentPage <= 1}
            className="rounded border px-3 py-1 text-sm disabled:opacity-50"
          >
            Previous
          </button>
          <span className="text-sm">
            Page {currentPage} of {totalPages}
          </span>
          <button
            type="button"
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={currentPage >= totalPages}
            className="rounded border px-3 py-1 text-sm disabled:opacity-50"
          >
            Next
          </button>
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-semibold">Revenue</h2>
          <div className="flex flex-wrap gap-3">
            <select
              value={productFilter}
              onChange={(e) => setProductFilter(e.target.value as ProductType | 'all')}
              className="rounded border px-3 py-2 text-sm"
            >
              <option value="all">All products</option>
              {PRODUCT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </div>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b">
                <th className="py-2">Date</th>
                <th className="py-2">Product</th>
                <th className="py-2">Amount</th>
              </tr>
            </thead>
            <tbody>
              {filteredRevenue.map((record) => (
                <tr key={record.id} className="border-b">
                  <td className="py-2">{record.date}</td>
                  <td className="py-2">{record.productType}</td>
                  <td className="py-2">{record.amount}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="text-sm font-medium">Total: {revenueTotal}</div>
        </div>

        <a
          href={GRAFANA_DASHBOARD_URL}
          target="_blank"
          rel="noreferrer"
          className="text-sm text-blue-600 underline"
        >
          Open observability dashboard
        </a>
      </div>
    </AdminRoleGuard>
  );
}
