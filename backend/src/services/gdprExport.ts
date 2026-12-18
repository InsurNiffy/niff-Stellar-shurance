import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';

/**
 * GDPR data export service.
 *
 * Allows a policyholder to request an export of all their personal data and
 * later download the generated export. Exports are scoped to the requesting
 * policyholder so no cross-user access is possible.
 */

export interface GdprExportRecord {
  id: string;
  policyholderId: string;
  status: 'pending' | 'ready' | 'failed';
  createdAt: string;
  completedAt?: string;
  filePath?: string;
  error?: string;
}

export interface PolicyholderData {
  policyholderId: string;
  profile?: Record<string, unknown>;
  policies?: unknown[];
  claims?: unknown[];
  documents?: unknown[];
  [key: string]: unknown;
}

/**
 * Loads all personal data belonging to a policyholder.
 *
 * The concrete data sources are injected so this service stays decoupled from
 * the persistence layer while guaranteeing the export is scoped to a single
 * policyholder.
 */
export type PolicyholderDataLoader = (
  policyholderId: string,
) => Promise<PolicyholderData>;

const EXPORT_DIR = path.join(process.cwd(), 'tmp', 'gdpr-exports');

const exportsById = new Map<string, GdprExportRecord>();

async function ensureExportDir(): Promise<void> {
  await fs.mkdir(EXPORT_DIR, { recursive: true });
}

/**
 * Requests a GDPR data export for the given policyholder.
 *
 * Returns a record the caller can use to poll for readiness and download the
 * generated file. The export is always bound to `policyholderId`.
 */
export async function requestGdprExport(
  policyholderId: string,
  loadData: PolicyholderDataLoader,
): Promise<GdprExportRecord> {
  if (!policyholderId) {
    throw new Error('policyholderId is required to request a GDPR export');
  }

  const record: GdprExportRecord = {
    id: randomUUID(),
    policyholderId,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  exportsById.set(record.id, record);

  try {
    const data = await loadData(policyholderId);
    await ensureExportDir();

    const filePath = path.join(EXPORT_DIR, `${record.id}.json`);
    const payload = {
      exportedAt: new Date().toISOString(),
      policyholderId,
      data,
    };
    await fs.writeFile(filePath, JSON.stringify(payload, null, 2), 'utf8');

    record.status = 'ready';
    record.completedAt = new Date().toISOString();
    record.filePath = filePath;
  } catch (err) {
    record.status = 'failed';
    record.error = err instanceof Error ? err.message : 'Unknown export error';
  }

  return record;
}

/**
 * Returns the export record for the given id, but only if it belongs to the
 * requesting policyholder. Returns null when the export does not exist or is
 * owned by a different policyholder (prevents cross-user access).
 */
export function getGdprExportForPolicyholder(
  exportId: string,
  policyholderId: string,
): GdprExportRecord | null {
  const record = exportsById.get(exportId);
  if (!record) return null;
  if (record.policyholderId !== policyholderId) return null;
  return record;
}

/**
 * Reads the generated export file for the requesting policyholder.
 *
 * Throws if the export is missing, not ready, or owned by another user.
 */
export async function downloadGdprExport(
  exportId: string,
  policyholderId: string,
): Promise<string> {
  const record = getGdprExportForPolicyholder(exportId, policyholderId);
  if (!record) {
    throw new Error('Export not found');
  }
  if (record.status !== 'ready' || !record.filePath) {
    throw new Error('Export is not ready for download');
  }
  return fs.readFile(record.filePath, 'utf8');
}
