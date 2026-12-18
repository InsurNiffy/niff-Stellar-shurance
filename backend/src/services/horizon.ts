import { CircuitBreaker, CircuitBreakerOptions } from './horizonCircuitBreaker';

export interface HorizonClientOptions extends CircuitBreakerOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

export class HorizonClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly breaker: CircuitBreaker;

  constructor(options: HorizonClientOptions = {}) {
    this.baseUrl = options.baseUrl ?? 'https://horizon.stellar.org';
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.breaker = new CircuitBreaker({
      failureThreshold: options.failureThreshold,
      cooldownMs: options.cooldownMs,
    });
  }

  getCircuitState() {
    return this.breaker.getState();
  }

  resetCircuit() {
    this.breaker.reset();
  }

  async get<T = unknown>(path: string): Promise<T> {
    return this.breaker.execute(async () => {
      const response = await this.fetchImpl(`${this.baseUrl}${path}`);
      if (!response.ok) {
        throw new Error(`Horizon request failed with status ${response.status}`);
      }
      return (await response.json()) as T;
    });
  }
}
