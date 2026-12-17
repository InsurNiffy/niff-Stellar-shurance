import dotenv from 'dotenv';

dotenv.config();

const parseNumber = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const parseBoolean = (value: string | undefined, fallback: boolean): boolean => {
  if (value === undefined) return fallback;
  return value.toLowerCase() === 'true';
};

export const config = {
  env: process.env.NODE_ENV || 'development',
  port: parseNumber(process.env.PORT, 3001),
  databaseUrl: process.env.DATABASE_URL || '',
  redisUrl: process.env.REDIS_URL || '',
  jwtSecret: process.env.JWT_SECRET || 'change-me-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  corsOrigin: process.env.CORS_ORIGIN || '*',
  stellar: {
    network: process.env.STELLAR_NETWORK || 'testnet',
    horizonUrl: process.env.STELLAR_HORIZON_URL || 'https://horizon-testnet.stellar.org',
    sorobanRpcUrl: process.env.SOROBAN_RPC_URL || 'https://soroban-testnet.stellar.org',
    networkPassphrase:
      process.env.STELLAR_NETWORK_PASSPHRASE || 'Test SDF Network ; September 2015',
    // Circuit breaker settings for Horizon API calls to prevent cascading failures
    circuitBreaker: {
      enabled: parseBoolean(process.env.HORIZON_CIRCUIT_BREAKER_ENABLED, true),
      failureThreshold: parseNumber(process.env.HORIZON_CIRCUIT_BREAKER_FAILURE_THRESHOLD, 5),
      successThreshold: parseNumber(process.env.HORIZON_CIRCUIT_BREAKER_SUCCESS_THRESHOLD, 2),
      timeout: parseNumber(process.env.HORIZON_CIRCUIT_BREAKER_TIMEOUT_MS, 30000),
      resetTimeout: parseNumber(process.env.HORIZON_CIRCUIT_BREAKER_RESET_TIMEOUT_MS, 60000),
      requestTimeout: parseNumber(process.env.HORIZON_REQUEST_TIMEOUT_MS, 10000),
    },
  },
  logging: {
    level: process.env.LOG_LEVEL || 'info',
  },
} as const;

export type Config = typeof config;
