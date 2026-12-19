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
const DEFAULT_RETENTION_DAYS = Number(process.env.NEXT_PUBLIC_AUDIT_RETENTION_DAYS ?? 365);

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
  const [retentionDays, setRetentionDays] = useState(DEFAULT_RETENTION_DAYS);
  const [purgedIds, setPurgedIds] = useState<string[]>([]);
  const [retentionMessage, setRetentionMessage] = useState<string | null>(null);

  const activeAuditLog = useMemo(
    () => AUDIT_LOG.filter((entry) => !purgedIds.includes(entry.id)),
    [purgedIds],
  );

  const retentionCutoff = useMemo(() => {
    const days = Number.isFinite(retentionDays) && retentionDays > 0 ? retentionDays : DEFAULT_RETENTION_DAYS;
    return Date.now() - days * 24 * 60 * 60 * 1000;
  }, [retentionDays]);

  const expiredEntries = useMemo(
    () => activeAuditLog.filter((entry) => new Date(entry.timestamp).getTime() < retentionCutoff),
    [activeAuditLog, retentionCutoff],
  );

  const handlePurgeExpired = () => {
    if (expiredEntries.length === 0) {
      setRetentionMessage('No records exceed the configured retention period.');
      return;
    }
    setPurgedIds((prev) => [...prev, ...expiredEntries.map((entry) => entry.id)]);
    setRetentionMessage(`Purged ${expiredEntries.length} record(s) older than ${retentionDays} day(s).`);
    setPage(1);
  };

  const filtered = useMemo(() => {
    const actor = actorFilter.trim().toLowerCase();
    const query = searchQuery.trim().toLowerCase();
    const start = startDate ? new Date(`${startDate}T00:00:00`).getTime() : null;
    const end = endDate ? new Date(`${endDate}T23:59:59.999`).getTime() : null;
    return activeAuditLog.filter((entry) => {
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
  }, [activeAuditLog, actionFilter, actorFilter, searchQuery, startDate, endDate]);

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
          <h1 className="text-2xl font-semibold">Audit Log</h1>
          <a
            href={GRAFANA_DASHBOARD_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded border px-3 py-1.5 text-sm"
          >
            Open Grafana Dashboard
          </a>
        </div>

        <section className="rounded border p-4">
          <div className="flex flex-wrap items-end gap-4">
            <div>
              <label htmlFor="retention-days" className="block text-sm font-medium">
                Retention period (days)
              </label>
              <input
                id="retention-days"
                type="number"
                min={1}
                value={retentionDays}
                onChange={(e) => setRetentionDays(Number(e.target.value))}
                className="mt-1 w-32 rounded border px-2 py-1"
              />
            </div>
            <button
              type="button"
              onClick={handlePurgeExpired}
              disabled={expiredEntries.length === 0}
              className="rounded border px-3 py-1.5 text-sm disabled:opacity-50"
            >
              Purge {expiredEntries.length} expired record(s)
            </button>
          </div>
          {retentionMessage && (
            <p className="mt-2 text-sm text-gray-600">{retentionMessage}</p>
          )}
        </section>

        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label htmlFor="action-filter" className="block text-sm font-medium">
              Action
            </label>
            <select
              id="action-filter"
              value={actionFilter}
              onChange={(e) => handleActionChange(e.target.value as AuditAction | 'all')}
              className="mt-1 rounded border px-2 py-1"
            >
              <option value="all">All</option>
              {ACTIONS.map((action) => (
                <option key={action} value={action}>
                  {action}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="actor-filter" className="block text-sm font-medium">
              Actor
            </label>
            <input
              id="actor-filter"
              value={actorFilter}
              onChange={(e) => handleActorChange(e.target.value)}
              className="mt-1 rounded border px-2 py-1"
            />
          </div>
          <div>
            <label htmlFor="search-query" className="block text-sm font-medium">
              Search
            </label>
            <input
              id="search-query"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="mt-1 rounded border px-2 py-1"
            />
          </div>
          <div>
            <label htmlFor="start-date" className="block text-sm font-medium">
              Start date
            </label>
            <input
              id="start-date"
              type="date"
              value={startDate}
              onChange={(e) => handleStartDateChange(e.target.value)}
              className="mt-1 rounded border px-2 py-1"
            />
          </div>
          <div>
            <label htmlFor="end-date" className="block text-sm font-medium">
              End date
            </label>
            <input
              id="end-date"
              type="date"
              value={endDate}
              onChange={(e) => handleEndDateChange(e.target.value)}
              className="mt-1 rounded border px-2 py-1"
            />
          </div>
          <button
            type="button"
            onClick={handleExport}
            disabled={isExporting}
            className="rounded border px-3 py-1.5 text-sm disabled:opacity-50"
          >
            {isExporting ? 'Exporting…' : 'Export'}
          </button>
          <button
            type="button"
            onClick={handleExportClaims}
            className="rounded border px-3 py-1.5 text-sm"
          >
            Export claims CSV
          </button>
        </div>

        {exportError && <p className="text-sm text-red-600">{exportError}</p>}
        {exportJob && (
          <p className="text-sm text-gray-600">
            Export job {exportJob.jobId}: {exportJob.status}
            {exportJob.downloadUrl && (
              <>
                {' '}
                <a href={exportJob.downloadUrl} className="underline">
                  Download
                </a>
              </>
            )}
          </p>
        )}

        <table className="w-full text-left text-sm">
          <thead>
            <tr>
              <th className="py-2">Timestamp</th>
              <th className="py-2">Actor</th>
              <th className="py-2">Action</th>
              <th className="py-2">Detail</th>
            </tr>
          </thead>
          <tbody>
            {pageEntries.map((entry) => (
              <tr key={entry.id} className="border-t">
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
            className="rounded border px-2 py-1 text-sm disabled:opacity-50"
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
            className="rounded border px-2 py-1 text-sm disabled:opacity-50"
          >
            Next
          </button>
        </div>

        <section className="rounded border p-4">
          <div className="flex flex-wrap items-end gap-4">
            <div>
              <label htmlFor="product-filter" className="block text-sm font-medium">
                Product
              </label>
              <select
                id="product-filter"
                value={productFilter}
                onChange={(e) => setProductFilter(e.target.value as ProductType | 'all')}
                className="mt-1 rounded border px-2 py-1"
              >
                <option value="all">All</option>
                {PRODUCT_TYPES.map((product) => (
                  <option key={product} value={product}>
                    {product}
                  </option>
                ))}
              </select>
            </div>
            <p className="text-sm font-medium">Total revenue: {revenueTotal}</p>
          </div>
        </section>
      </div>
    </AdminRoleGuard>
  );
}
