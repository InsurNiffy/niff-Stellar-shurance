import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';

/**
 * Impersonation middleware (Issue #2100).
 *
 * Allows a support agent to view the app as a specific policyholder for
 * debugging and support purposes. When the `x-impersonate-user-id` header is
 * present, the impersonated wallet address is stored on
 * `request.impersonateUserId`. Downstream controllers/services that resolve
 * the acting user from `request.user.walletAddress` can fall back to
 * `request.impersonateUserId` so reads are scoped to the impersonated
 * policyholder. The impersonated user's data is never modified — read-only
 * support debugging only. Global JWT authentication still guards all routes.
 */
@Injectable()
export class ImpersonationMiddleware implements NestMiddleware {
  use(req: Request & { impersonateUserId?: string }, _res: Response, next: NextFunction): void {
    const raw = req.headers['x-impersonate-user-id'];
    const target = raw ? String(Array.isArray(raw) ? raw[0] : raw).trim() : '';
    if (target) req.impersonateUserId = target;
    next();
  }
}
