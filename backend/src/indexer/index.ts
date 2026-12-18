import { Horizon, Server } from '@stellar/stellar-sdk';
import { EventEmitter } from 'events';

/**
 * Stellar Horizon event listener for on-chain policy events.
 *
 * Subscribes to Horizon's streaming API (SSE) for transactions involving the
 * configured policy contract and emits normalized policy events for existing
 * policy handling/dispatch to consume.
 */

export interface PolicyEvent {
  type: 'policy_created' | 'policy_updated' | 'policy_cancelled' | 'policy_claimed' | 'unknown';
  contractId: string;
  transactionHash: string;
  ledger: number;
  timestamp: string;
  raw: unknown;
}

export interface HorizonListenerConfig {
  horizonUrl: string;
  policyContractId: string;
  networkPassphrase?: string;
  reconnectDelayMs?: number;
}

const DEFAULT_RECONNECT_DELAY_MS = 5000;

function resolveConfig(overrides?: Partial<HorizonListenerConfig>): HorizonListenerConfig {
  const horizonUrl =
    overrides?.horizonUrl ??
    process.env.STELLAR_HORIZON_URL ??
    process.env.HORIZON_URL ??
    'https://horizon-testnet.stellar.org';

  const policyContractId =
    overrides?.policyContractId ??
    process.env.POLICY_CONTRACT_ID ??
    process.env.STELLAR_POLICY_CONTRACT_ID ??
    '';

  if (!policyContractId) {
    throw new Error(
      'HorizonListener: policy contract id is required (set POLICY_CONTRACT_ID or STELLAR_POLICY_CONTRACT_ID)',
    );
  }

  return {
    horizonUrl,
    policyContractId,
    networkPassphrase: overrides?.networkPassphrase ?? process.env.STELLAR_NETWORK_PASSPHRASE,
    reconnectDelayMs: overrides?.reconnectDelayMs ?? DEFAULT_RECONNECT_DELAY_MS,
  };
}

function classifyPolicyEvent(tx: any): PolicyEvent['type'] {
  const memo: string = (tx?.memo ?? '').toString().toLowerCase();
  if (memo.includes('policy_created') || memo.includes('create_policy')) return 'policy_created';
  if (memo.includes('policy_updated') || memo.includes('update_policy')) return 'policy_updated';
  if (memo.includes('policy_cancelled') || memo.includes('cancel_policy')) return 'policy_cancelled';
  if (memo.includes('policy_claimed') || memo.includes('claim_policy')) return 'policy_claimed';
  return 'unknown';
}

function isPolicyRelated(tx: any, policyContractId: string): boolean {
  if (!tx) return false;
  const memo: string = (tx?.memo ?? '').toString().toLowerCase();
  if (memo.includes('policy')) return true;

  const operations: any[] = tx?.operations ?? [];
  return operations.some((op) => {
    const contractId =
      op?.contractId ??
      op?.contract_id ??
      op?.source_account ??
      op?.address ??
      '';
    return typeof contractId === 'string' && contractId === policyContractId;
  });
}

export class HorizonPolicyEventListener extends EventEmitter {
  private readonly config: HorizonListenerConfig;
  private server: Server;
  private closeStream?: () => void;
  private stopped = false;
  private reconnectTimer?: NodeJS.Timeout;

  constructor(overrides?: Partial<HorizonListenerConfig>) {
    super();
    this.config = resolveConfig(overrides);
    this.server = new Server(this.config.horizonUrl);
  }

  /** Start streaming policy-related transactions from Horizon. */
  start(): void {
    this.stopped = false;
    this.subscribe();
  }

  /** Stop streaming and clean up any pending reconnect. */
  stop(): void {
    this.stopped = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = undefined;
    }
    if (this.closeStream) {
      this.closeStream();
      this.closeStream = undefined;
    }
  }

  private subscribe(): void {
    if (this.stopped) return;

    const builder = this.server
      .transactions()
      .cursor('now')
      .stream({
        onmessage: (tx: any) => this.handleTransaction(tx),
        onerror: (err: unknown) => {
          this.emit('error', err);
          this.scheduleReconnect();
        },
      });

    this.closeStream = () => {
      try {
        builder();
      } catch {
        // ignore close errors
      }
    };
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined;
      this.subscribe();
    }, this.config.reconnectDelayMs);
  }

  private handleTransaction(tx: any): void {
    if (!isPolicyRelated(tx, this.config.policyContractId)) return;

    const event: PolicyEvent = {
      type: classifyPolicyEvent(tx),
      contractId: this.config.policyContractId,
      transactionHash: tx?.hash ?? tx?.id ?? '',
      ledger: Number(tx?.ledger_attr ?? tx?.ledger ?? 0),
      timestamp: tx?.created_at ?? new Date().toISOString(),
      raw: tx,
    };

    this.emit('policyEvent', event);
    this.emit(event.type, event);
  }
}

export function createHorizonPolicyEventListener(
  overrides?: Partial<HorizonListenerConfig>,
): HorizonPolicyEventListener {
  return new HorizonPolicyEventListener(overrides);
}

export default HorizonPolicyEventListener;
