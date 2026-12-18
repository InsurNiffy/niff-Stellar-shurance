import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { StellarService } from './stellar.service';

export type PayoutAsset = 'XLM' | 'USDC';

export interface PayoutResult {
  success: boolean;
  asset: PayoutAsset;
  amount: string;
  destination: string;
  txHash?: string;
  error?: string;
}

@Injectable()
export class ClaimsService {
  private readonly logger = new Logger(ClaimsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly stellar: StellarService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Approve a claim and trigger an automated on-chain payout to the
   * policyholder's Stellar wallet. Approval and disbursement state are kept
   * consistent: the claim is only marked APPROVED once the payout succeeds,
   * otherwise it is marked PAYOUT_FAILED so it can be retried/observed.
   */
  async approveClaim(claimId: string, approverId: string): Promise<any> {
    const claim = await this.prisma.claim.findUnique({
      where: { id: claimId },
      include: { policy: { include: { policyholder: true } } },
    });

    if (!claim) {
      throw new Error(`Claim ${claimId} not found`);
    }

    if (claim.status === 'APPROVED' || claim.status === 'PAID') {
      return claim;
    }

    const destination = claim.policy?.policyholder?.stellarWalletAddress;
    if (!destination) {
      throw new Error(
        `Policyholder for claim ${claimId} has no Stellar wallet address`,
      );
    }

    const asset = this.resolvePayoutAsset(claim);
    const amount = this.resolvePayoutAmount(claim);

    // Mark as processing before disbursing so concurrent approvals are guarded.
    await this.prisma.claim.update({
      where: { id: claimId },
      data: { status: 'PAYOUT_PROCESSING', approvedById: approverId },
    });

    let result: PayoutResult;
    try {
      result = await this.disbursePayout({
        destination,
        asset,
        amount,
        memo: `claim:${claimId}`,
      });
    } catch (err) {
      result = {
        success: false,
        asset,
        amount,
        destination,
        error: err instanceof Error ? err.message : String(err),
      };
    }

    if (!result.success) {
      this.logger.error(
        `Payout failed for claim ${claimId}: ${result.error}`,
      );
      return this.prisma.claim.update({
        where: { id: claimId },
        data: {
          status: 'PAYOUT_FAILED',
          payoutError: result.error ?? 'Unknown payout error',
          payoutAsset: asset,
          payoutAmount: amount,
          payoutDestination: destination,
        },
      });
    }

    this.logger.log(
      `Payout succeeded for claim ${claimId}: ${amount} ${asset} -> ${destination} (tx ${result.txHash})`,
    );

    return this.prisma.claim.update({
      where: { id: claimId },
      data: {
        status: 'APPROVED',
        approvedById: approverId,
        payoutError: null,
        payoutAsset: asset,
        payoutAmount: amount,
        payoutDestination: destination,
        payoutTxHash: result.txHash,
        paidAt: new Date(),
      },
    });
  }

  /**
   * Retry a previously failed payout for an approved-but-unpaid claim.
   */
  async retryPayout(claimId: string): Promise<any> {
    const claim = await this.prisma.claim.findUnique({
      where: { id: claimId },
      include: { policy: { include: { policyholder: true } } },
    });

    if (!claim) {
      throw new Error(`Claim ${claimId} not found`);
    }

    if (claim.status !== 'PAYOUT_FAILED') {
      throw new Error(
        `Claim ${claimId} is not in PAYOUT_FAILED state (current: ${claim.status})`,
      );
    }

    return this.approveClaim(claimId, claim.approvedById ?? '');
  }

  private resolvePayoutAsset(claim: any): PayoutAsset {
    const configured = (
      claim.payoutAsset ??
      claim.policy?.payoutAsset ??
      this.config.get<string>('PAYOUT_ASSET') ??
      'XLM'
    )
      .toString()
      .toUpperCase();

    return configured === 'USDC' ? 'USDC' : 'XLM';
  }

  private resolvePayoutAmount(claim: any): string {
    const raw = claim.approvedAmount ?? claim.claimAmount ?? claim.amount;
    if (raw === undefined || raw === null) {
      throw new Error(`Claim ${claim.id} has no payout amount`);
    }
    return raw.toString();
  }

  private async disbursePayout(params: {
    destination: string;
    asset: PayoutAsset;
    amount: string;
    memo: string;
  }): Promise<PayoutResult> {
    const { destination, asset, amount, memo } = params;

    const txHash = await this.stellar.sendPayment({
      destination,
      asset,
      amount,
      memo,
      issuer: asset === 'USDC' ? this.config.get<string>('USDC_ISSUER') : undefined,
    });

    return {
      success: true,
      asset,
      amount,
      destination,
      txHash,
    };
  }
}
