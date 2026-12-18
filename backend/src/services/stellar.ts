import { Horizon } from '@stellar/stellar-sdk';

const HORIZON_URL = process.env.STELLAR_HORIZON_URL || 'https://horizon-testnet.stellar.org';

const FAILURE_THRESHOLD = Number(process.env.HORIZON_CB_FAILURE_THRESHOLD || 5);
const RESET_TIMEOUT_MS = Number(process.env.HORIZON_CB_RESET_TIMEOUT_MS || 30000);
const HALF_OPEN_MAX_CALLS = Number(process.env.HORIZON_CB_HALF_OPEN_MAX_CALLS || 1);

type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

class CircuitBreaker {
  private state: CircuitState = 'CLOSED';
  private failureCount = 0;
  private openedAt = 0;
  private halfOpenCalls = 0;

  get currentState(): CircuitState {
    if (this.state === 'OPEN' && Date.now() - this.openedAt >= RESET_TIMEOUT_MS) {
      this.state = 'HALF_OPEN';
      this.halfOpenCalls = 0;
    }
    return this.state;
  }

  async execute<T>(fn: () => Promise<T>): Promise<T> {
    const state = this.currentState;

    if (state === 'OPEN') {
      throw new Error('Stellar Horizon circuit breaker is OPEN; request rejected');
    }

    if (state === 'HALF_OPEN') {
      if (this.halfOpenCalls >= HALF_OPEN_MAX_CALLS) {
        throw new Error('Stellar Horizon circuit breaker is HALF_OPEN; request rejected');
      }
      this.halfOpenCalls += 1;
    }

    try {
      const result = await fn();
      this.onSuccess();
      return result;
    } catch (error) {
      this.onFailure();
      throw error;
    }
  }

  private onSuccess(): void {
    this.failureCount = 0;
    this.halfOpenCalls = 0;
    this.state = 'CLOSED';
  }

  private onFailure(): void {
    this.failureCount += 1;

    if (this.state === 'HALF_OPEN' || this.failureCount >= FAILURE_THRESHOLD) {
      this.state = 'OPEN';
      this.openedAt = Date.now();
    }
  }
}

const horizonCircuitBreaker = new CircuitBreaker();
const horizonServer = new Horizon.Server(HORIZON_URL);

export async function withHorizonCircuitBreaker<T>(fn: () => Promise<T>): Promise<T> {
  return horizonCircuitBreaker.execute(fn);
}

export async function getHorizonAccount(accountId: string) {
  return withHorizonCircuitBreaker(() => horizonServer.loadAccount(accountId));
}

export async function getHorizonTransactions(accountId: string, limit = 10) {
  return withHorizonCircuitBreaker(() =>
    horizonServer.transactions().forAccount(accountId).limit(limit).call()
  );
}

export async function getHorizonPayments(accountId: string, limit = 10) {
  return withHorizonCircuitBreaker(() =>
    horizonServer.payments().forAccount(accountId).limit(limit).call()
  );
}

export function getHorizonCircuitState(): CircuitState {
  return horizonCircuitBreaker.currentState;
}

export { horizonServer };
