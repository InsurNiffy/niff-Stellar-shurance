import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';

/**
 * GDPR data export routes for policyholders.
 *
 * A policyholder can request an export of all their personal data and then
 * download the generated export. Access is restricted to the authenticated
 * policyholder's own data.
 */

export interface PolicyholderDataStore {
  /** Collect all personal data belonging to the given policyholder. */
  collectPersonalData(policyholderId: string): Promise<Record<string, unknown>>;
}

interface ExportRecord {
  id: string;
  policyholderId: string;
  status: 'pending' | 'ready';
  data?: Record<string, unknown>;
  createdAt: string;
  expiresAt: string;
}

const EXPORT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

/**
 * In-memory export registry. In production this would be backed by durable
 * storage, but the interface above keeps the route logic storage-agnostic.
 */
const exports = new Map<string, ExportRecord>();

function getAuthenticatedPolicyholderId(req: Request): string | null {
  const user = (req as Request & { user?: { id?: string; role?: string } }).user;
  if (!user || !user.id) return null;
  return user.id;
}

function pruneExpired(): void {
  const now = Date.now();
  for (const [id, record] of exports) {
    if (new Date(record.expiresAt).getTime() <= now) {
      exports.delete(id);
    }
  }
}

export function createPolicyholderRouter(store: PolicyholderDataStore): Router {
  const router = Router();

  /**
   * POST /policyholders/me/data-export
   * Request a GDPR export of the authenticated policyholder's personal data.
   */
  router.post(
    '/me/data-export',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const policyholderId = getAuthenticatedPolicyholderId(req);
        if (!policyholderId) {
          return res.status(401).json({ error: 'Authentication required' });
        }

        pruneExpired();

        const data = await store.collectPersonalData(policyholderId);
        const now = new Date();
        const record: ExportRecord = {
          id: crypto.randomUUID(),
          policyholderId,
          status: 'ready',
          data,
          createdAt: now.toISOString(),
          expiresAt: new Date(now.getTime() + EXPORT_TTL_MS).toISOString(),
        };
        exports.set(record.id, record);

        return res.status(202).json({
          exportId: record.id,
          status: record.status,
          downloadUrl: `/policyholders/me/data-export/${record.id}`,
          expiresAt: record.expiresAt,
        });
      } catch (err) {
        return next(err);
      }
    },
  );

  /**
   * GET /policyholders/me/data-export/:exportId
   * Download a previously generated export. Only the policyholder who
   * requested the export may download it.
   */
  router.get(
    '/me/data-export/:exportId',
    (req: Request, res: Response) => {
      const policyholderId = getAuthenticatedPolicyholderId(req);
      if (!policyholderId) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      pruneExpired();

      const record = exports.get(req.params.exportId);
      if (!record) {
        return res.status(404).json({ error: 'Export not found or expired' });
      }

      // Enforce ownership: no cross-user access.
      if (record.policyholderId !== policyholderId) {
        return res.status(403).json({ error: 'Forbidden' });
      }

      res.setHeader('Content-Type', 'application/json');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="gdpr-export-${record.id}.json"`,
      );
      return res.status(200).json({
        exportId: record.id,
        generatedAt: record.createdAt,
        data: record.data,
      });
    },
  );

  return router;
}

export default createPolicyholderRouter;
