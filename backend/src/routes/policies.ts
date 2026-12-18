import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { Keypair, Asset, TransactionBuilder, Networks, Operation, BASE_FEE, Horizon } from '@stellar/stellar-sdk';

const router = Router();

const HORIZON_URL = process.env.STELLAR_HORIZON_URL || 'https://horizon-testnet.stellar.org';
const NETWORK_PASSPHRASE = process.env.STELLAR_NETWORK_PASSPHRASE || Networks.TESTNET;
const ISSUER_SECRET = process.env.STELLAR_ISSUER_SECRET || '';
const ISSUER_PUBLIC = process.env.STELLAR_ISSUER_PUBLIC || '';

const server = new Horizon.Server(HORIZON_URL);

interface Policy {
  id: string;
  holder: string;
  coverage: number;
  assetCode: string;
  issuer: string;
  txHash?: string;
  status: 'issued' | 'minted' | 'failed';
  createdAt: string;
}

const policies = new Map<string, Policy>();

/**
 * Mint a Stellar asset representing an issued policy as a verifiable on-chain token.
 * Each policy gets a unique asset code (POLICY-<shortId>) issued by the platform issuer account.
 */
async function mintPolicyAsset(policy: Policy): Promise<{ txHash: string; assetCode: string }> {
  if (!ISSUER_SECRET || !ISSUER_PUBLIC) {
    throw new Error('Stellar issuer credentials are not configured');
  }

  const issuerKeypair = Keypair.fromSecret(ISSUER_SECRET);
  const assetCode = policy.assetCode;
  const asset = new Asset(assetCode, ISSUER_PUBLIC);

  const issuerAccount = await server.loadAccount(ISSUER_PUBLIC);

  const transaction = new TransactionBuilder(issuerAccount, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      Operation.payment({
        destination: policy.holder,
        asset,
        amount: '1',
      })
    )
    .setTimeout(30)
    .build();

  transaction.sign(issuerKeypair);

  const result = await server.submitTransaction(transaction);
  return { txHash: result.hash, assetCode };
}

/**
 * POST /policies
 * Issue a new policy and mint its on-chain NFT representation via Stellar asset issuance.
 */
router.post('/', async (req: Request, res: Response) => {
  try {
    const { holder, coverage } = req.body;

    if (!holder || typeof coverage !== 'number') {
      return res.status(400).json({ error: 'holder and numeric coverage are required' });
    }

    const id = uuidv4();
    const shortId = id.replace(/-/g, '').slice(0, 8).toUpperCase();
    const assetCode = `POL${shortId}`;

    const policy: Policy = {
      id,
      holder,
      coverage,
      assetCode,
      issuer: ISSUER_PUBLIC,
      status: 'issued',
      createdAt: new Date().toISOString(),
    };

    policies.set(id, policy);

    try {
      const { txHash } = await mintPolicyAsset(policy);
      policy.txHash = txHash;
      policy.status = 'minted';
    } catch (mintError) {
      policy.status = 'failed';
      console.error('Policy NFT minting failed:', mintError);
    }

    return res.status(201).json(policy);
  } catch (error) {
    console.error('Policy issuance error:', error);
    return res.status(500).json({ error: 'Failed to issue policy' });
  }
});

/**
 * GET /policies/:id
 */
router.get('/:id', (req: Request, res: Response) => {
  const policy = policies.get(req.params.id);
  if (!policy) {
    return res.status(404).json({ error: 'Policy not found' });
  }
  return res.json(policy);
});

/**
 * GET /policies
 */
router.get('/', (_req: Request, res: Response) => {
  return res.json(Array.from(policies.values()));
});

export default router;
