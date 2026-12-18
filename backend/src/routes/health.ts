import { Router, Request, Response } from 'express';
import { SorobanRpcService } from '../soroban/soroban-rpc.service';
import { PrismaClient } from '@prisma/client';
import { checkRedisHealth } from '../redis/client';

export function createHealthRouter(sorobanRpcService?: SorobanRpcService): Router {
  const router = Router();

  router.get('/', async (_req: Request, res: Response) => {
    const breakerState = sorobanRpcService?.getBreakerState() ?? 'closed';

    // Actively verify database connectivity.
    let database = 'ok';
    try {
      const db = new PrismaClient();
      await db.$queryRaw`SELECT 1`;
      await db.$disconnect();
    } catch {
      database = 'unreachable';
    }

    // Actively verify Redis connectivity.
    let redis = 'ok';
    try {
      const redisHealthy = await checkRedisHealth();
      if (!redisHealthy) redis = 'unreachable';
    } catch {
      redis = 'unreachable';
    }

    const healthy = database === 'ok' && redis === 'ok' && breakerState !== 'open';

    res.status(healthy ? 200 : 503).json({
      status: healthy ? 'ok' : 'degraded',
      checks: {
        database,
        redis,
        soroban: { breaker: breakerState },
      },
      timestamp: new Date().toISOString(),
    });
  });

  return router;
}
