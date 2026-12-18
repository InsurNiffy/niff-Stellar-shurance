import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as StellarSdk from '@stellar/stellar-sdk';

export type PayoutAsset = 'XLM' | 'USDC';

export interface PayoutResult {
  success: boolean;
  txHash?: string;
  asset: PayoutAsset;
  amount: string;
  destination: string;
  error?: string;
}

@Injectable()
export class StellarService {
  private readonly logger = new Logger(StellarService.name);
  private readonly server: StellarSdk.Horizon.Server;
  private readonly networkPassphrase: string;
  private readonly sourceSecret: string;
  private readonly usdcIssuer: string;

  constructor(private readonly configService: ConfigService) {
    const horizonUrl =
      this.configService.get<string>('STELLAR_HORIZON_URL') ??
      'https://horizon-testnet.stellar.org';
    this.server = new StellarSdk.Horizon.Server(horizonUrl);
    this.networkPassphrase =
      this.configService.get<string>('STELLAR_NETWORK_PASSPHRASE') ??
      StellarSdk.Networks.TESTNET;
    this.sourceSecret = this.configService.get<string>('STELLAR_PAYOUT_SECRET') ?? '';
    this.usdcIssuer = this.configService.get<string>('STELLAR_USDC_ISSUER') ?? '';
  }

  /**
   * Disburse a payout to a policyholder's Stellar wallet.
   * Supports native XLM and USDC (issued asset).
   */
  async disbursePayout(
    destination: string,
    amount: string,
    asset: PayoutAsset = 'XLM',
  ): Promise<PayoutResult> {
    const base: Omit<PayoutResult, 'success'> = { asset, amount, destination };

    if (!this.sourceSecret) {
      const error = 'Stellar payout source secret is not configured';
      this.logger.error(error);
      return { ...base, success: false, error };
    }

    try {
      const sourceKeypair = StellarSdk.Keypair.fromSecret(this.sourceSecret);
      const sourceAccount = await this.server.loadAccount(sourceKeypair.publicKey());

      const payoutAsset =
        asset === 'USDC'
          ? new StellarSdk.Asset('USDC', this.usdcIssuer)
          : StellarSdk.Asset.native();

      const transaction = new StellarSdk.TransactionBuilder(sourceAccount, {
        fee: StellarSdk.BASE_FEE,
        networkPassphrase: this.networkPassphrase,
      })
        .addOperation(
          StellarSdk.Operation.payment({
            destination,
            asset: payoutAsset,
            amount,
          }),
        )
        .setTimeout(30)
        .build();

      transaction.sign(sourceKeypair);

      const response = await this.server.submitTransaction(transaction);
      this.logger.log(
        `Payout of ${amount} ${asset} to ${destination} succeeded (tx: ${response.hash})`,
      );

      return { ...base, success: true, txHash: response.hash };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      this.logger.error(
        `Payout of ${amount} ${asset} to ${destination} failed: ${error}`,
      );
      return { ...base, success: false, error };
    }
  }
}
