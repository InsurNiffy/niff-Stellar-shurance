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
      setExportJob({
        jobId: data.jobId,
        status: data.status ?? 'queued',
        downloadUrl: data.downloadUrl,
      });
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to start export');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <AdminRoleGuard>
      <div className="space-y-6 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-2xl font-semibold">Admin Audit</h1>
          <a
            href={GRAFANA_DASHBOARD_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center rounded-md border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            Open Grafana Dashboard
          </a>
        </div>

        <div className="flex flex-wrap items-end gap-4">
          <label className="flex flex-col text-sm">
            <span className="mb-1 font-medium">Action</span>
            <select
              value={actionFilter}
              onChange={(e) => handleActionChange(e.target.value as AuditAction | 'all')}
              className="rounded-md border border-gray-300 px-2 py-1"
            >
              <option value="all">All</option>
              {ACTIONS.map((action) => (
                <option key={action} value={action}>
                  {action}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col text-sm">
            <span className="mb-1 font-medium">Actor</span>
            <input
              type="text"
              value={actorFilter}
              onChange={(e) => handleActorChange(e.target.value)}
              placeholder="Filter by actor"
              className="rounded-md border border-gray-300 px-2 py-1"
            />
          </label>

          <label className="flex flex-col text-sm">
            <span className="mb-1 font-medium">Search</span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search audit log"
              className="rounded-md border border-gray-300 px-2 py-1"
            />
          </label>

          <label className="flex flex-col text-sm">
            <span className="mb-1 font-medium">Start date</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => handleStartDateChange(e.target.value)}
              className="rounded-md border border-gray-300 px-2 py-1"
            />
          </label>

          <label className="flex flex-col text-sm">
            <span className="mb-1 font-medium">End date</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => handleEndDateChange(e.target.value)}
              className="rounded-md border border-gray-300 px-2 py-1"
            />
          </label>

          <button
            type="button"
            onClick={handleExport}
            disabled={isExporting}
            className="rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {isExporting ? 'Exporting…' : 'Export audit log'}
          </button>

          <button
            type="button"
            onClick={handleExportClaims}
            className="rounded-md border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            Export claims CSV
          </button>
        </div>

        {exportError && (
          <p className="text-sm text-red-600" role="alert">
            {exportError}
          </p>
        )}

        {exportJob && (
          <div className="rounded-md border border-gray-200 p-3 text-sm">
            <p>
              Export job <span className="font-mono">{exportJob.jobId}</span> — status:{' '}
              <span className="font-medium">{exportJob.status}</span>
            </p>
            {exportJob.downloadUrl && (
              <a
                href={exportJob.downloadUrl}
                className="text-blue-600 underline"
                download
              >
                Download export
              </a>
            )}
          </div>
        )}

        <div className="overflow-x-auto rounded-md border border-gray-200">
          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Timestamp</th>
                <th className="px-3 py-2 text-left font-medium">Actor</th>
                <th className="px-3 py-2 text-left font-medium">Action</th>
                <th className="px-3 py-2 text-left font-medium">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {pageEntries.map((entry) => (
                <tr key={entry.id}>
                  <td className="px-3 py-2 whitespace-nowrap">{entry.timestamp}</td>
                  <td className="px-3 py-2">{entry.actor}</td>
                  <td className="px-3 py-2">{entry.action}</td>
                  <td className="px-3 py-2">{entry.detail}</td>
                </tr>
              ))}
              {pageEntries.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-3 py-4 text-center text-gray-500">
                    No audit entries match the current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between text-sm">
          <span>
            Page {currentPage} of {totalPages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1}
              className="rounded-md border border-gray-300 px-3 py-1 disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages}
              className="rounded-md border border-gray-300 px-3 py-1 disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-end gap-4">
            <h2 className="text-lg font-semibold">Revenue</h2>
            <label className="flex flex-col text-sm">
              <span className="mb-1 font-medium">Product</span>
              <select
                value={productFilter}
                onChange={(e) => setProductFilter(e.target.value as ProductType | 'all')}
                className="rounded-md border border-gray-300 px-2 py-1"
              >
                <option value="all">All</option>
                {PRODUCT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </label>
            <span className="text-sm font-medium">Total: {revenueTotal}</span>
          </div>

          <div className="overflow-x-auto rounded-md border border-gray-200">
            <table className="min-w-full divide-y divide-gray-200 text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Date</th>
                  <th className="px-3 py-2 text-left font-medium">Product</th>
                  <th className="px-3 py-2 text-left font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredRevenue.map((record) => (
                  <tr key={record.id}>
                    <td className="px-3 py-2 whitespace-nowrap">{record.date}</td>
                    <td className="px-3 py-2">{record.productType}</td>
                    <td className="px-3 py-2">{record.amount}</td>
                  </tr>
                ))}
                {filteredRevenue.length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-3 py-4 text-center text-gray-500">
                      No revenue records match the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </AdminRoleGuard>
  );
}
