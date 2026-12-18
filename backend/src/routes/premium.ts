import { Router, Request, Response } from 'express';
import axios from 'axios';

const router = Router();

const ANCHOR_HOME_DOMAIN = process.env.ANCHOR_HOME_DOMAIN || 'testanchor.stellar.org';
const ANCHOR_ASSET_CODE = process.env.ANCHOR_ASSET_CODE || 'USDC';
const ANCHOR_ASSET_ISSUER =
  process.env.ANCHOR_ASSET_ISSUER || 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';
const STELLAR_NETWORK = process.env.STELLAR_NETWORK || 'testnet';
const ANCHOR_ACCOUNT = process.env.ANCHOR_ACCOUNT || '';

interface Sep1Toml {
  transfer_server?: string;
  web_auth_endpoint?: string;
  signing_key?: string;
}

interface DepositSession {
  transactionId: string;
  interactiveUrl: string;
  status: string;
}

const depositSessions = new Map<string, DepositSession>();

async function fetchSep1Toml(): Promise<Sep1Toml> {
  const url = `https://${ANCHOR_HOME_DOMAIN}/.well-known/stellar.toml`;
  const { data } = await axios.get<string>(url, { responseType: 'text' });
  const toml: Sep1Toml = {};
  for (const line of data.split('\n')) {
    const match = line.match(/^\s*([a-z_]+)\s*=\s*"([^"]+)"/);
    if (!match) continue;
    const [, key, value] = match;
    if (key === 'transfer_server') toml.transfer_server = value;
    if (key === 'web_auth_endpoint') toml.web_auth_endpoint = value;
    if (key === 'signing_key') toml.signing_key = value;
  }
  return toml;
}

async function authenticateSep10(webAuthEndpoint: string): Promise<string> {
  if (!ANCHOR_ACCOUNT) {
    throw new Error('ANCHOR_ACCOUNT is not configured');
  }
  const challengeRes = await axios.get(webAuthEndpoint, {
    params: { account: ANCHOR_ACCOUNT },
  });
  const challenge = challengeRes.data?.transaction;
  if (!challenge) {
    throw new Error('Failed to obtain SEP-10 challenge');
  }
  const tokenRes = await axios.post(
    webAuthEndpoint,
    { transaction: challenge },
    { headers: { 'Content-Type': 'application/json' } }
  );
  const token = tokenRes.data?.token;
  if (!token) {
    throw new Error('Failed to obtain SEP-10 token');
  }
  return token;
}

router.post('/anchor/deposit', async (_req: Request, res: Response) => {
  try {
    const toml = await fetchSep1Toml();
    if (!toml.transfer_server || !toml.web_auth_endpoint) {
      return res.status(502).json({ error: 'Anchor SEP-1 discovery incomplete' });
    }

    const token = await authenticateSep10(toml.web_auth_endpoint);

    const depositRes = await axios.post(
      `${toml.transfer_server}/transactions/deposit/interactive`,
      {
        asset_code: ANCHOR_ASSET_CODE,
        asset_issuer: ANCHOR_ASSET_ISSUER,
        account: ANCHOR_ACCOUNT,
        network: STELLAR_NETWORK,
      },
      { headers: { Authorization: `Bearer ${token}` } }
    );

    const transactionId: string = depositRes.data?.id;
    const interactiveUrl: string = depositRes.data?.url;
    if (!transactionId || !interactiveUrl) {
      return res.status(502).json({ error: 'Anchor did not return deposit session' });
    }

    depositSessions.set(transactionId, {
      transactionId,
      interactiveUrl,
      status: 'pending_user_transfer_start',
    });

    return res.json({ transactionId, interactiveUrl });
  } catch (err) {
    return res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/anchor/deposit/:transactionId', async (req: Request, res: Response) => {
  const { transactionId } = req.params;
  try {
    const toml = await fetchSep1Toml();
    if (!toml.transfer_server || !toml.web_auth_endpoint) {
      return res.status(502).json({ error: 'Anchor SEP-1 discovery incomplete' });
    }

    const token = await authenticateSep10(toml.web_auth_endpoint);
    const txRes = await axios.get(
      `${toml.transfer_server}/transaction`,
      {
        params: { id: transactionId },
        headers: { Authorization: `Bearer ${token}` },
      }
    );

    const status: string = txRes.data?.transaction?.status || 'unknown';
    const session = depositSessions.get(transactionId);
    if (session) {
      session.status = status;
    }

    const completed = status === 'completed';
    return res.json({
      transactionId,
      status,
      completed,
      premiumEntitlement: completed ? 'granted' : 'pending',
    });
  } catch (err) {
    return res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
