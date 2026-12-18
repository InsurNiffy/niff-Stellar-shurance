import { logger } from '../../utils/logger';

export type ClaimStatus = 'pending' | 'approved' | 'rejected' | 'paid';

export interface Claim {
  id: string;
  status: ClaimStatus;
  amount?: number;
  currency?: string;
  claimantPhone?: string;
  claimantName?: string;
}

export interface SmsProvider {
  send(to: string, body: string): Promise<void>;
}

class NoopSmsProvider implements SmsProvider {
  async send(to: string, body: string): Promise<void> {
    logger.info('SMS provider disabled; skipping message', { to, body });
  }
}

class TwilioSmsProvider implements SmsProvider {
  constructor(
    private readonly accountSid: string,
    private readonly authToken: string,
    private readonly fromNumber: string,
  ) {}

  async send(to: string, body: string): Promise<void> {
    const url = `https://api.twilio.com/2010-04-01/Accounts/${this.accountSid}/Messages.json`;
    const params = new URLSearchParams({ To: to, From: this.fromNumber, Body: body });
    const auth = Buffer.from(`${this.accountSid}:${this.authToken}`).toString('base64');
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    });
    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Twilio SMS failed (${response.status}): ${text}`);
    }
  }
}

export function createSmsProvider(env: NodeJS.ProcessEnv = process.env): SmsProvider {
  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER } = env;
  if (TWILIO_ACCOUNT_SID && TWILIO_AUTH_TOKEN && TWILIO_FROM_NUMBER) {
    return new TwilioSmsProvider(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER);
  }
  return new NoopSmsProvider();
}

const CRITICAL_STATUSES: ReadonlySet<ClaimStatus> = new Set(['approved', 'rejected', 'paid']);

export function composeClaimSms(claim: Claim): string | null {
  if (!CRITICAL_STATUSES.has(claim.status)) {
    return null;
  }
  const amount = claim.amount !== undefined
    ? ` of ${claim.currency ?? 'USD'} ${claim.amount.toFixed(2)}`
    : '';
  switch (claim.status) {
    case 'approved':
      return `Your claim ${claim.id}${amount} has been approved.`;
    case 'rejected':
      return `Your claim ${claim.id}${amount} has been rejected.`;
    case 'paid':
      return `Your claim ${claim.id}${amount} has been paid out.`;
    default:
      return null;
  }
}

export class ClaimService {
  private readonly smsProvider: SmsProvider;

  constructor(smsProvider: SmsProvider = createSmsProvider()) {
    this.smsProvider = smsProvider;
  }

  async transitionStatus(claim: Claim, nextStatus: ClaimStatus): Promise<Claim> {
    const updated: Claim = { ...claim, status: nextStatus };
    await this.notifyCriticalUpdate(updated);
    return updated;
  }

  async notifyCriticalUpdate(claim: Claim): Promise<void> {
    const body = composeClaimSms(claim);
    if (!body || !claim.claimantPhone) {
      return;
    }
    try {
      await this.smsProvider.send(claim.claimantPhone, body);
    } catch (error) {
      logger.error('Failed to send claim SMS notification', { claimId: claim.id, error });
    }
  }
}
