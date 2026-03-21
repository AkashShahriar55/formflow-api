import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Not } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { Subscription } from './subscription.entity';
import { User } from '../users/user.entity';
import { Form, FormStatus } from '../forms/form.entity';

export interface LimitCheckResult {
  allowed: boolean;
  reason?: string;
  currentCount: number;
  limit: number;
}

export interface AIAccessResult {
  allowed: boolean;
  reason?: string;
  remainingGenerations: number;
}

export interface UsageStats {
  formsUsed: number;
  formsLimit: number;
  responsesPerFormLimit: number;
  fileUploadSizeMB: number;
  plan: string;
  status: string;
}

@Injectable()
export class PlanEnforcementService {
  constructor(
    @InjectRepository(Subscription)
    private subscriptionRepository: Repository<Subscription>,
    @InjectRepository(User)
    private userRepository: Repository<User>,
    @InjectRepository(Form)
    private formRepository: Repository<Form>,
    private configService: ConfigService,
  ) {}

  /**
   * Check if user can create a new form
   */
  async canCreateForm(userId: string): Promise<LimitCheckResult> {
    // Get user's subscription
    const subscription = await this.subscriptionRepository.findOne({
      where: { userId },
    });

    if (!subscription) {
      // No subscription found, treat as free tier
      const limits = this.configService.get('stripe.limits.free');
      const currentCount = await this.getFormCount(userId);

      return {
        allowed: currentCount < limits.forms,
        reason: currentCount >= limits.forms ? 'Form limit reached for free plan' : undefined,
        currentCount,
        limit: limits.forms,
      };
    }

    // Get plan limits
    const limits = this.configService.get(`stripe.limits.${subscription.plan}`);

    if (!limits) {
      // Fallback to free tier if plan not found
      const freeLimits = this.configService.get('stripe.limits.free');
      const currentCount = await this.getFormCount(userId);

      return {
        allowed: currentCount < freeLimits.forms,
        reason: currentCount >= freeLimits.forms ? 'Form limit reached' : undefined,
        currentCount,
        limit: freeLimits.forms,
      };
    }

    // Count user's forms (including archived, excluding deleted)
    const currentCount = await this.getFormCount(userId);

    // Check if unlimited (-1 means unlimited)
    if (limits.forms === -1) {
      return {
        allowed: true,
        currentCount,
        limit: -1,
      };
    }

    // Check against limit
    const allowed = currentCount < limits.forms;

    return {
      allowed,
      reason: allowed ? undefined : `Form limit reached: ${currentCount}/${limits.forms} forms`,
      currentCount,
      limit: limits.forms,
    };
  }

  /**
   * Check if form can receive more responses
   */
  async canSubmitResponse(formId: string): Promise<LimitCheckResult> {
    const form = await this.formRepository.findOne({
      where: { id: formId },
      relations: ['user'],
    });

    if (!form) {
      return {
        allowed: false,
        reason: 'Form not found',
        currentCount: 0,
        limit: 0,
      };
    }

    // Get form owner's subscription
    const subscription = await this.subscriptionRepository.findOne({
      where: { userId: form.userId },
    });

    const plan = subscription?.plan || 'free';
    const limits = this.configService.get(`stripe.limits.${plan}`);

    if (!limits) {
      return {
        allowed: false,
        reason: 'Plan limits not configured',
        currentCount: form.responseCount,
        limit: 0,
      };
    }

    // Check if unlimited
    if (limits.responsesPerForm === -1) {
      return {
        allowed: true,
        currentCount: form.responseCount,
        limit: -1,
      };
    }

    // Check against limit
    const allowed = form.responseCount < limits.responsesPerForm;

    return {
      allowed,
      reason: allowed ? undefined : `Response limit reached for this form`,
      currentCount: form.responseCount,
      limit: limits.responsesPerForm,
    };
  }

  /**
   * Check if user can use AI features
   */
  async canUseAI(userId: string): Promise<AIAccessResult> {
    // Get user's subscription
    const subscription = await this.subscriptionRepository.findOne({
      where: { userId },
    });

    const plan = subscription?.plan || 'free';

    // Free users cannot use AI
    if (plan === 'free') {
      return {
        allowed: false,
        reason: 'AI features are not available on the free plan',
        remainingGenerations: 0,
      };
    }

    // Paid plans (starter/premium/pro/business) can use AI
    // For now, we don't track monthly generation limits
    // This can be enhanced later with AI usage tracking
    return {
      allowed: true,
      remainingGenerations: -1, // Unlimited for now
    };
  }

  /**
   * Get user's current usage statistics
   */
  async getUserUsageStats(userId: string): Promise<UsageStats> {
    const subscription = await this.subscriptionRepository.findOne({
      where: { userId },
    });

    const plan = subscription?.plan || 'free';
    const limits = this.configService.get(`stripe.limits.${plan}`);

    if (!limits) {
      return {
        formsUsed: 0,
        formsLimit: 0,
        responsesPerFormLimit: 0,
        fileUploadSizeMB: 0,
        plan: 'free',
        status: 'active',
      };
    }

    const formsUsed = await this.getFormCount(userId);

    return {
      formsUsed,
      formsLimit: limits.forms,
      responsesPerFormLimit: limits.responsesPerForm,
      fileUploadSizeMB: limits.fileUploadSize,
      plan,
      status: subscription?.status || 'active',
    };
  }

  /**
   * Get user's form count (including archived, excluding deleted)
   */
  private async getFormCount(userId: string): Promise<number> {
    return this.formRepository.count({
      where: {
        userId,
        // Count all forms except those that might be explicitly deleted
        // Since FormStatus doesn't have DELETED, we count all statuses
      },
    });
  }

  /**
   * Check if user can upload file of specific size
   */
  async canUploadFile(userId: string, fileSizeMB: number): Promise<LimitCheckResult> {
    const subscription = await this.subscriptionRepository.findOne({
      where: { userId },
    });

    const plan = subscription?.plan || 'free';
    const limits = this.configService.get(`stripe.limits.${plan}`);

    if (!limits) {
      return {
        allowed: false,
        reason: 'Plan limits not configured',
        currentCount: fileSizeMB,
        limit: 0,
      };
    }

    const allowed = fileSizeMB <= limits.fileUploadSize;

    return {
      allowed,
      reason: allowed ? undefined : `File size exceeds plan limit of ${limits.fileUploadSize}MB`,
      currentCount: fileSizeMB,
      limit: limits.fileUploadSize,
    };
  }

  /**
   * Check if user has access to a specific feature
   */
  async hasFeatureAccess(userId: string, feature: string): Promise<boolean> {
    const subscription = await this.subscriptionRepository.findOne({
      where: { userId },
    });

    const plan = subscription?.plan || 'free';
    const limits = this.configService.get(`stripe.limits.${plan}`);

    if (!limits) {
      return false;
    }

    return limits[feature] === true;
  }
}
