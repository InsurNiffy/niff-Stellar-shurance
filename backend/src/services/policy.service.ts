import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Policy, PolicyStatus } from '../entities/policy.entity';
import { CreatePolicyDto } from '../dto/create-policy.dto';
import { StellarService } from './stellar.service';

@Injectable()
export class PolicyService {
  private readonly logger = new Logger(PolicyService.name);

  constructor(
    @InjectRepository(Policy)
    private readonly policyRepository: Repository<Policy>,
    private readonly stellarService: StellarService,
  ) {}

  async create(createPolicyDto: CreatePolicyDto): Promise<Policy> {
    const policy = this.policyRepository.create({
      ...createPolicyDto,
      status: PolicyStatus.PENDING,
    });

    const savedPolicy = await this.policyRepository.save(policy);

    try {
      const assetCode = this.buildPolicyAssetCode(savedPolicy.id);
      const mintResult = await this.stellarService.mintPolicyAsset({
        assetCode,
        policyId: savedPolicy.id,
        holderPublicKey: createPolicyDto.holderPublicKey,
        metadata: {
          policyNumber: savedPolicy.policyNumber,
          coverageAmount: savedPolicy.coverageAmount,
          premium: savedPolicy.premium,
        },
      });

      savedPolicy.assetCode = assetCode;
      savedPolicy.assetIssuer = mintResult.issuer;
      savedPolicy.nftTokenId = mintResult.tokenId;
      savedPolicy.mintedAt = new Date();
      savedPolicy.status = PolicyStatus.ACTIVE;

      return this.policyRepository.save(savedPolicy);
    } catch (error) {
      this.logger.error(
        `Failed to mint policy NFT for policy ${savedPolicy.id}: ${error.message}`,
      );
      savedPolicy.status = PolicyStatus.FAILED;
      await this.policyRepository.save(savedPolicy);
      throw new BadRequestException('Failed to mint on-chain policy NFT');
    }
  }

  async findOne(id: string): Promise<Policy> {
    const policy = await this.policyRepository.findOne({ where: { id } });
    if (!policy) {
      throw new NotFoundException(`Policy ${id} not found`);
    }
    return policy;
  }

  async verifyOnChain(id: string): Promise<boolean> {
    const policy = await this.findOne(id);
    if (!policy.assetCode || !policy.assetIssuer) {
      return false;
    }
    return this.stellarService.verifyPolicyAsset({
      assetCode: policy.assetCode,
      issuer: policy.assetIssuer,
      holderPublicKey: policy.holderPublicKey,
    });
  }

  private buildPolicyAssetCode(policyId: string): string {
    const sanitized = policyId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    return `POL${sanitized.slice(0, 9)}`;
  }
}
