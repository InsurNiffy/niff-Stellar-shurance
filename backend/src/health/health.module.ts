import { Controller, Get, Module, Res } from '@nestjs/common';
import { Response } from 'express';
import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';

const prisma = new PrismaClient();

@Controller('health')
export class HealthController {
  @Get()
  async check(@Res() res: Response) {
    const checks: Record<string, string> = {};
    let healthy = true;

    try {
      await prisma.$queryRaw`SELECT 1`;
      checks.database = 'ok';
    } catch {
      checks.database = 'error';
      healthy = false;
    }

    const redisUrl = process.env.REDIS_URL;
    if (!redisUrl) {
      checks.redis = 'error';
      healthy = false;
    } else {
      const redis = new Redis(redisUrl, {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        connectTimeout: 2000,
      });
      try {
        await redis.connect();
        const pong = await redis.ping();
        checks.redis = pong === 'PONG' ? 'ok' : 'error';
        if (pong !== 'PONG') healthy = false;
      } catch {
        checks.redis = 'error';
        healthy = false;
      } finally {
        redis.disconnect();
      }
    }

    return res.status(healthy ? 200 : 503).json({
      status: healthy ? 'ok' : 'error',
      checks,
    });
  }
}

@Module({
  controllers: [HealthController],
})
export class HealthModule {}
