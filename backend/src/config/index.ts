import dotenv from 'dotenv';

dotenv.config();

const parseNumber = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const config = {
  port: parseNumber(process.env.PORT, 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: process.env.DATABASE_URL || '',
  redisUrl: process.env.REDIS_URL || '',
  jwtSecret: process.env.JWT_SECRET || 'change-me-in-production',
  stellar: {
    horizonUrl: process.env.STELLAR_HORIZON_URL || 'https://horizon.stellar.org',
    networkPassphrase:
      process.env.STELLAR_NETWORK_PASSPHRASE ||
      'Public Global Stellar Network ; September 2015',
    circuitBreaker: {
      failureThreshold: parseNumber(
        process.env.HORIZON_CIRCUIT_FAILURE_THRESHOLD,
        5,
      ),
      cooldownMs: parseNumber(
        process.env.HORIZON_CIRCUIT_COOLDOWN_MS,
        30000,
      ),
      halfOpenMaxCalls: parseNumber(
        process.env.HORIZON_CIRCUIT_HALF_OPEN_MAX_CALLS,
        1,
      ),
    },
  },
};

export default config;
