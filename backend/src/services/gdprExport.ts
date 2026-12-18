import { Request, Response } from 'express';

/**
 * Minimal data-access contract required to assemble a policyholder's
 * personal data export. Implementations are expected to scope every
 * lookup to the authenticated policyholder's id.
 */
export interface GdprExportDataSource {
  getPolicyholder(policyholderId: string): Promise<Record<string, unknown> | null>;
  getPolicies(policyholderId: string): Promise<Record<string, unknown>[]>;
  getClaims(policyholderId: string): Promise<Record<string, unknown>[]>;
  getDocuments(policyholderId: string): Promise<Record<string, unknown>[]>;
  getConsents(policyholderId: string): Promise<Record<string, unknown>[]>;
}

export interface GdprExport {
  exportedAt: string;
  policyholderId: string;
  policyholder: Record<string, unknown> | null;
  policies: Record<string, unknown>[];
  claims: Record<string, unknown>[];
  documents: Record<string, unknown>[];
  consents: Record<string, unknown>[];
}

/**
 * Resolve the authenticated policyholder id from the request.
 * Returns null when the request is not authenticated as a policyholder.
 */
export function getAuthenticatedPolicyholderId(req: Request): string | null {
  const user = (req as Request & { user?: { id?: string; role?: string } }).user;
  if (!user || !user.id) {
    return null;
  }
  if (user.role && user.role !== 'policyholder') {
    return null;
  }
  return user.id;
}

/**
 * Build a machine-readable GDPR export containing all personal data
 * associated with the given policyholder.
 */
export async function buildGdprExport(
  policyholderId: string,
  dataSource: GdprExportDataSource,
): Promise<GdprExport> {
  const [policyholder, policies, claims, documents, consents] = await Promise.all([
    dataSource.getPolicyholder(policyholderId),
    dataSource.getPolicies(policyholderId),
    dataSource.getClaims(policyholderId),
    dataSource.getDocuments(policyholderId),
    dataSource.getConsents(policyholderId),
  ]);

  return {
    exportedAt: new Date().toISOString(),
    policyholderId,
    policyholder,
    policies,
    claims,
    documents,
    consents,
  };
}

/**
 * Express handler for GET /api/policyholders/me/gdpr-export.
 * Only the authenticated policyholder's own data is exported; the id is
 * always derived from the session, never from client-supplied input.
 */
export function createGdprExportHandler(dataSource: GdprExportDataSource) {
  return async function gdprExportHandler(req: Request, res: Response): Promise<void> {
    const policyholderId = getAuthenticatedPolicyholderId(req);
    if (!policyholderId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    try {
      const data = await buildGdprExport(policyholderId, dataSource);
      res.setHeader('Content-Type', 'application/json');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="gdpr-export-${policyholderId}.json"`,
      );
      res.status(200).json(data);
    } catch (err) {
      res.status(500).json({ error: 'Failed to generate GDPR export' });
    }
  };
}
