import { Address, Contract, Keypair, TransactionBuilder, nativeToScVal, scValToNative, xdr } from '@stellar/stellar-sdk';
import { Server } from '@stellar/stellar-sdk/rpc';

export interface PolicyRecord {
  policyId: string;
  owner: string;
  coverageAmount: string;
  premium: string;
  active: boolean;
  createdAt: number;
}

export interface TransferPolicyParams {
  policyId: string;
  newOwner: string;
  signer: Keypair;
  contractId: string;
  networkPassphrase: string;
  rpcUrl: string;
}

export interface TransferPolicyResult {
  txHash: string;
  policyId: string;
  previousOwner: string;
  newOwner: string;
}

const ZERO_ADDRESS = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';

function assertValidStellarAddress(address: string, label: string): void {
  if (!address || typeof address !== 'string') {
    throw new Error(`${label} is required`);
  }
  if (address === ZERO_ADDRESS) {
    throw new Error(`${label} must not be the zero address`);
  }
  try {
    Address.fromString(address);
  } catch {
    throw new Error(`${label} is not a valid Stellar address: ${address}`);
  }
}

/**
 * Fetch the current on-chain owner of a policy.
 */
export async function getPolicyOwner(
  policyId: string,
  contractId: string,
  rpcUrl: string,
  networkPassphrase: string,
): Promise<string> {
  const server = new Server(rpcUrl);
  const contract = new Contract(contractId);
  const account = await server.getAccount(contractId).catch(() => null);
  if (!account) {
    throw new Error('Unable to resolve contract account for policy lookup');
  }
  const tx = new TransactionBuilder(account, {
    fee: '100',
    networkPassphrase,
  })
    .addOperation(contract.call('get_policy_owner', nativeToScVal(policyId, { type: 'string' })))
    .setTimeout(30)
    .build();

  const sim = await server.simulateTransaction(tx);
  if ('error' in sim) {
    throw new Error(`Failed to read policy owner: ${sim.error}`);
  }
  const retval = (sim as { result?: { retval: xdr.ScVal } }).result?.retval;
  if (!retval) {
    throw new Error('Policy owner lookup returned no value');
  }
  return String(scValToNative(retval));
}

/**
 * Transfer ownership of a policy to another Stellar address.
 * Only the current policyholder may transfer; the contract enforces this
 * on-chain and this helper validates inputs before submitting.
 */
export async function transferPolicy(params: TransferPolicyParams): Promise<TransferPolicyResult> {
  const { policyId, newOwner, signer, contractId, networkPassphrase, rpcUrl } = params;

  if (!policyId) {
    throw new Error('policyId is required');
  }
  assertValidStellarAddress(newOwner, 'newOwner');

  const previousOwner = signer.publicKey();
  if (previousOwner === newOwner) {
    throw new Error('newOwner must differ from the current owner');
  }

  const server = new Server(rpcUrl);
  const contract = new Contract(contractId);
  const account = await server.getAccount(previousOwner);

  const tx = new TransactionBuilder(account, {
    fee: '100',
    networkPassphrase,
  })
    .addOperation(
      contract.call(
        'transfer_policy',
        nativeToScVal(policyId, { type: 'string' }),
        Address.fromString(previousOwner).toScVal(),
        Address.fromString(newOwner).toScVal(),
      ),
    )
    .setTimeout(30)
    .build();

  const prepared = await server.prepareTransaction(tx);
  prepared.sign(signer);

  const sendResult = await server.sendTransaction(prepared);
  if (sendResult.status === 'ERROR') {
    throw new Error(`Policy transfer failed: ${JSON.stringify(sendResult.errorResult ?? sendResult)}`);
  }

  const txHash = sendResult.hash;
  let status = sendResult.status;
  for (let i = 0; i < 30 && status === 'PENDING'; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const txStatus = await server.getTransaction(txHash);
    status = txStatus.status as typeof status;
    if (status === 'SUCCESS') {
      break;
    }
    if (status === 'FAILED') {
      throw new Error(`Policy transfer transaction failed: ${txHash}`);
    }
  }

  if (status !== 'SUCCESS') {
    throw new Error(`Policy transfer did not confirm in time: ${txHash}`);
  }

  return {
    txHash,
    policyId,
    previousOwner,
    newOwner,
  };
}
