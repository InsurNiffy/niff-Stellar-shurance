import { EventEmitter } from 'events';

/**
 * Stellar Horizon event listener for on-chain policy events.
 *
 * Subscribes to Horizon's streaming API (SSE) for transactions involving the
 * configured policy contract and emits normalized policy events for existing
 * policy handling/dispatch code to consume.
 */

export interface HorizonPolicyEvent {
  /** Horizon transaction hash. */
  txHash: string;
  /** Ledger sequence the transaction was included in. */
  ledger: number;
  /** ISO timestamp of the transaction. */
  createdAt: string;
  /** Source account of the transaction. */
  sourceAccount: string;
  /** Policy contract identifier the transaction targeted. */
  contractId: string;
  /** Raw Horizon transaction record for downstream inspection. */
  raw: Record<string, unknown>;
}

export interface HorizonListenerOptions {
  /** Horizon base URL, e.g. https://horizon-testnet.stellar.org. */
  horizonUrl?: string;
  /** Policy contract identifier to filter transactions by. */
  contractId?: string;
  /** Optional network passphrase used for Horizon requests. */
  networkPassphrase?: string;
  /** Reconnect delay in ms after a stream error. */
  reconnectDelayMs?: number;
}

const DEFAULT_HORIZON_URL = 'https://horizon-testnet.stellar.org';
const DEFAULT_RECONNECT_DELAY_MS = 5000;

export class HorizonPolicyListener extends EventEmitter {
  private readonly horizonUrl: string;
  private readonly contractId: string;
  private readonly networkPassphrase?: string;
  private readonly reconnectDelayMs: number;
  private abortController: AbortController | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(options: HorizonListenerOptions = {}) {
    super();
    this.horizonUrl = (
      options.horizonUrl ??
      process.env.HORIZON_URL ??
      DEFAULT_HORIZON_URL
    ).replace(/\/$/, '');
    this.contractId =
      options.contractId ??
      process.env.POLICY_CONTRACT_ID ??
      process.env.NEXT_PUBLIC_POLICY_CONTRACT_ID ??
      '';
    this.networkPassphrase =
      options.networkPassphrase ?? process.env.STELLAR_NETWORK_PASSPHRASE;
    this.reconnectDelayMs =
      options.reconnectDelayMs ?? DEFAULT_RECONNECT_DELAY_MS;
  }

  /** Start streaming policy-related transactions from Horizon. */
  start(): void {
    if (this.running) return;
    this.running = true;
    void this.connect();
  }

  /** Stop streaming and clear any pending reconnect. */
  stop(): void {
    this.running = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
  }

  private buildStreamUrl(): string {
    const params = new URLSearchParams({ cursor: 'now', order: 'asc' });
    if (this.contractId) {
      // Horizon supports filtering transactions by contract via the
      // `contract_id` query parameter on the transactions endpoint.
      params.set('contract_id', this.contractId);
    }
    return `${this.horizonUrl}/transactions?${params.toString()}`;
  }

  private async connect(): Promise<void> {
    if (!this.running) return;

    this.abortController = new AbortController();
    const headers: Record<string, string> = {
      Accept: 'text/event-stream',
    };
    if (this.networkPassphrase) {
      headers['X-Network-Passphrase'] = this.networkPassphrase;
    }

    try {
      const response = await fetch(this.buildStreamUrl(), {
        headers,
        signal: this.abortController.signal,
      });

      if (!response.ok || !response.body) {
        throw new Error(
          `Horizon stream failed with status ${response.status}`
        );
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (this.running) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        // SSE events are separated by a blank line.
        const chunks = buffer.split('\n\n');
        buffer = chunks.pop() ?? '';

        for (const chunk of chunks) {
          this.handleSseChunk(chunk);
        }
      }
    } catch (error) {
      if (this.running) {
        this.emit('error', error);
      }
    } finally {
      this.abortController = null;
      if (this.running) {
        this.scheduleReconnect();
      }
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect();
    }, this.reconnectDelayMs);
  }

  private handleSseChunk(chunk: string): void {
    const dataLines = chunk
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim());

    if (dataLines.length === 0) return;

    const payload = dataLines.join('\n');
    if (!payload || payload === '"hello"') return;

    try {
      const record = JSON.parse(payload) as Record<string, unknown>;
      const event = this.toPolicyEvent(record);
      if (event) {
        this.emit('policyEvent', event);
      }
    } catch {
      // Ignore malformed SSE payloads rather than terminating the stream.
    }
  }

  private toPolicyEvent(
    record: Record<string, unknown>
  ): HorizonPolicyEvent | null {
    const txHash = typeof record.hash === 'string' ? record.hash : undefined;
    if (!txHash) return null;

    const ledger =
      typeof record.ledger === 'number'
        ? record.ledger
        : Number(record.ledger_attr ?? record.ledger ?? 0);

    const createdAt =
      typeof record.created_at === 'string'
        ? record.created_at
        : new Date().toISOString();

    const sourceAccount =
      typeof record.source_account === 'string'
        ? record.source_account
        : '';

    return {
      txHash,
      ledger: Number.isFinite(ledger) ? ledger : 0,
      createdAt,
      sourceAccount,
      contractId: this.contractId,
      raw: record,
    };
  }
}

export function createHorizonPolicyListener(
  options?: HorizonListenerOptions
): HorizonPolicyListener {
  return new HorizonPolicyListener(options);
}
