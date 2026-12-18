export type SmsProvider = {
  send(to: string, body: string): Promise<void>;
};

export type SmsConfig = {
  accountSid?: string;
  authToken?: string;
  fromNumber?: string;
};

export type CriticalClaimEvent = 'approved' | 'rejected' | 'payout';

export type ClaimNotification = {
  claimId: string;
  recipientPhone: string;
  event: CriticalClaimEvent;
  amount?: number;
  reason?: string;
};

const noopProvider: SmsProvider = {
  async send() {
    // SMS notifications disabled: provider not configured.
  },
};

function createTwilioProvider(config: SmsConfig): SmsProvider {
  const { accountSid, authToken, fromNumber } = config;
  return {
    async send(to: string, body: string) {
      const url = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
      const params = new URLSearchParams({ To: to, From: fromNumber as string, Body: body });
      const auth = Buffer.from(`${accountSid}:${authToken}`).toString('base64');
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      });
      if (!res.ok) {
        throw new Error(`Twilio SMS failed with status ${res.status}`);
      }
    },
  };
}

export function createSmsProvider(config: SmsConfig = {}): SmsProvider {
  const { accountSid, authToken, fromNumber } = config;
  if (accountSid && authToken && fromNumber) {
    return createTwilioProvider(config);
  }
  return noopProvider;
}

export function composeClaimSms(notification: ClaimNotification): string {
  const { claimId, event, amount, reason } = notification;
  switch (event) {
    case 'approved':
      return `Your claim ${claimId} has been approved.`;
    case 'rejected':
      return `Your claim ${claimId} has been rejected${reason ? `: ${reason}` : ''}.`;
    case 'payout':
      return `A payout${amount !== undefined ? ` of ${amount}` : ''} for claim ${claimId} has been processed.`;
  }
}

export async function sendClaimSms(
  notification: ClaimNotification,
  provider: SmsProvider = createSmsProvider({
    accountSid: process.env.TWILIO_ACCOUNT_SID,
    authToken: process.env.TWILIO_AUTH_TOKEN,
    fromNumber: process.env.TWILIO_FROM_NUMBER,
  }),
): Promise<void> {
  const body = composeClaimSms(notification);
  await provider.send(notification.recipientPhone, body);
}
