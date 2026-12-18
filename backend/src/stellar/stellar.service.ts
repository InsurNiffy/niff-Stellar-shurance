import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Asset,
  Horizon,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
} from '@stellar/stellar-sdk';

export interface PolicyNftMintResult {
  assetCode: string;
  assetIssuer: string;
  transactionHash: string;
  ledger?: number;
}

@Injectable()
export class StellarService {
  private readonly logger = new Logger(StellarService.name);
  private readonly server: Horizon.Server;
  private readonly networkPassphrase: string;
  private readonly issuerKeypair: Keypair;
  private readonly distributionKeypair: Keypair;

  constructor(private readonly configService: ConfigService) {
    const horizonUrl =
      this.configService.get<string>('STELLAR_HORIZON_URL') ??
      'https://horizon-testnet.stellar.org';
    this.server = new Horizon.Server(horizonUrl);

    const network = this.configService.get<string>('STELLAR_NETWORK') ?? 'testnet';
    this.networkPassphrase =
      network === 'public' ? Networks.PUBLIC : Networks.TESTNET;

    const issuerSecret = this.configService.get<string>('STELLAR_ISSUER_SECRET');
    const distributionSecret = this.configService.get<string>(
      'STELLAR_DISTRIBUTION_SECRET',
    );
    if (!issuerSecret || !distributionSecret) {
      throw new Error(
        'STELLAR_ISSUER_SECRET and STELLAR_DISTRIBUTION_SECRET must be configured',
      );
    }
    this.issuerKeypair = Keypair.fromSecret(issuerSecret);
    this.distributionKeypair = Keypair.fromSecret(distributionSecret);
  }

  /**
   * Derives a deterministic, Stellar-compliant 4-12 char alphanumeric asset code
   * for a given policy so each issued policy maps to a unique on-chain token.
   */
  buildPolicyAssetCode(policyId: string): string {
    const sanitized = policyId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    const suffix = sanitized.slice(-8).padStart(8, '0');
    return `POL${suffix}`.slice(0, 12);
  }

  /**
   * Mints a Stellar asset representing the issued policy as a verifiable
   * on-chain token. Returns the asset code, issuer, and transaction hash.
   */
  async mintPolicyNft(
    policyId: string,
    recipientPublicKey: string,
    amount = '1',
  ): Promise<PolicyNftMintResult> {
    const assetCode = this.buildPolicyAssetCode(policyId);
    const asset = new Asset(assetCode, this.issuerKeypair.publicKey());

    const issuerAccount = await this.server.loadAccount(
      this.issuerKeypair.publicKey(),
    );

    const mintTx = new TransactionBuilder(issuerAccount, {
      fee: '100',
      networkPassphrase: this.networkPassphrase,
    })
      .addOperation(
        Operation.payment({
          destination: recipientPublicKey,
          asset,
          amount,
        }),
      )
      .setTimeout(30)
      .build();

    mintTx.sign(this.issuerKeypair);
    const mintResponse = await this.server.submitTransaction(mintTx);

    this.logger.log(
      `Minted policy NFT ${assetCode} for policy ${policyId} (tx ${mintResponse.hash})`,
    );

    return {
      assetCode,
      assetIssuer: this.issuerKeypair.publicKey(),
      transactionHash: mintResponse.hash,
      ledger: mintResponse.ledger_attr,
    };
  }
}
