import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { Subscription, SubscriptionStatus, PlanType } from './subscription.entity';
import { Invoice } from './invoice.entity';
import { User } from '../users/user.entity';
import { Form } from '../forms/form.entity';

// Dynamic import for Stripe to avoid TypeScript errors if package not installed
let StripeLib: any = null;
try {
  StripeLib = require('stripe');
} catch (e) {
  console.warn('Stripe package not installed. Run: npm install stripe or rebuild Docker container.');
}

type StripeInstance = any;

@Injectable()
export class SubscriptionsService {
  private stripe: StripeInstance | null = null;

  constructor(
    @InjectRepository(Subscription)
    private subscriptionRepository: Repository<Subscription>,
    @InjectRepository(Invoice)
    private invoiceRepository: Repository<Invoice>,
    @InjectRepository(User)
    private userRepository: Repository<User>,
    @InjectRepository(Form)
    private formRepository: Repository<Form>,
    private configService: ConfigService,
  ) {
    this.initializeStripe();
  }

  private initializeStripe() {
    // Try both ConfigService and direct env access
    const stripeSecretKey = 
      this.configService.get<string>('STRIPE_SECRET_KEY') || 
      process.env.STRIPE_SECRET_KEY;
    
    if (!stripeSecretKey || stripeSecretKey === 'sk_test_...' || stripeSecretKey.includes('...')) {
      console.warn('STRIPE_SECRET_KEY is not properly set. Payment features will be disabled.');
      console.warn('Current value:', stripeSecretKey ? 'Set but appears to be placeholder' : 'Not set');
      return;
    }

    if (!StripeLib) {
      console.error('❌ Stripe package is not installed. Please rebuild Docker container or run: npm install stripe');
      return;
    }

    try {
      this.stripe = new StripeLib(stripeSecretKey, {
        apiVersion: '2023-10-16',
      });
      console.log('✅ Stripe initialized successfully');
    } catch (error: any) {
      console.error('❌ Failed to initialize Stripe:', error.message);
      this.stripe = null;
    }
  }

  async getOrCreateSubscription(userId: string): Promise<Subscription> {
    let subscription = await this.subscriptionRepository.findOne({
      where: { userId },
    });

    if (!subscription) {
      subscription = this.subscriptionRepository.create({
        userId,
        plan: PlanType.FREE,
        status: SubscriptionStatus.ACTIVE,
      });
      await this.subscriptionRepository.save(subscription);
    }

    return subscription;
  }

  async getSubscription(userId: string): Promise<Subscription> {
    const subscription = await this.subscriptionRepository.findOne({
      where: { userId },
    });

    if (!subscription) {
      return this.getOrCreateSubscription(userId);
    }

    return subscription;
  }

  async createCheckoutSession(
    userId: string,
    plan: 'pro' | 'business',
    successUrl: string,
    cancelUrl: string,
  ): Promise<{ sessionId: string; url: string }> {
    if (!this.stripe) {
      const secretKey = this.configService.get<string>('STRIPE_SECRET_KEY') || process.env.STRIPE_SECRET_KEY;
      if (!secretKey || secretKey.includes('...')) {
        throw new BadRequestException(
          'Stripe is not configured. Please set STRIPE_SECRET_KEY in your environment variables.'
        );
      }
      throw new BadRequestException(
        'Stripe initialization failed. Please check your STRIPE_SECRET_KEY and ensure the stripe package is installed.'
      );
    }

    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    let subscription = await this.getOrCreateSubscription(userId);

    // Get or create Stripe customer
    let customerId = subscription.stripeCustomerId;
    if (!customerId) {
      const customer = await this.stripe.customers.create({
        email: user.email,
        name: user.name,
        metadata: {
          userId: user.id,
        },
      });
      customerId = customer.id;

      subscription.stripeCustomerId = customerId;
      await this.subscriptionRepository.save(subscription);
    }

    // Get price ID from config - try both ConfigService and direct env access
    const priceEnvKey = `STRIPE_PRICE_${plan.toUpperCase()}`;
    const priceId = 
      this.configService.get<string>(priceEnvKey) || 
      process.env[priceEnvKey];
    
    if (!priceId) {
      console.error(`Missing ${priceEnvKey} environment variable`);
      throw new BadRequestException(
        `Price for plan "${plan}" is not configured. Please set ${priceEnvKey} in your environment variables.`
      );
    }

    // Create checkout session
    const session = await this.stripe.checkout.sessions.create({
      customer: customerId,
      mode: 'subscription',
      payment_method_types: ['card'],
      line_items: [
        {
          price: priceId,
          quantity: 1,
        },
      ],
      success_url: `${successUrl}?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: cancelUrl,
      metadata: {
        userId: user.id,
        plan,
      },
      subscription_data: {
        metadata: {
          userId: user.id,
          plan,
        },
      },
    });

    return {
      sessionId: session.id,
      url: session.url!,
    };
  }

  async createPortalSession(userId: string, returnUrl: string): Promise<{ url: string }> {
    if (!this.stripe) {
      throw new BadRequestException('Stripe is not configured');
    }

    const subscription = await this.getSubscription(userId);

    if (!subscription.stripeCustomerId) {
      throw new BadRequestException('No billing information found. Please subscribe first.');
    }

    const session = await this.stripe.billingPortal.sessions.create({
      customer: subscription.stripeCustomerId,
      return_url: returnUrl,
    });

    return { url: session.url };
  }

  async handleWebhookEvent(event: any): Promise<void> {
    switch (event.type) {
      case 'checkout.session.completed':
        await this.handleCheckoutCompleted(event.data.object);
        break;

      case 'customer.subscription.created':
      case 'customer.subscription.updated':
        await this.handleSubscriptionUpdated(event.data.object);
        break;

      case 'customer.subscription.deleted':
        await this.handleSubscriptionDeleted(event.data.object);
        break;

      case 'invoice.payment_succeeded':
        await this.handlePaymentSucceeded(event.data.object);
        break;

      case 'invoice.payment_failed':
        await this.handlePaymentFailed(event.data.object);
        break;

      default:
        console.log(`Unhandled webhook event type: ${event.type}`);
    }
  }

  private async handleCheckoutCompleted(session: any): Promise<void> {
    const userId = session.metadata?.userId;
    if (!userId) return;

    const subscription = await this.getOrCreateSubscription(userId);
    
    if (session.subscription) {
      subscription.stripeSubscriptionId = session.subscription as string;
      subscription.stripeCustomerId = session.customer as string;
      await this.subscriptionRepository.save(subscription);
    }
  }

  private async handleSubscriptionUpdated(stripeSubscription: any): Promise<void> {
    try {
      const userId = stripeSubscription.metadata?.userId;
      if (!userId) {
        console.log('⚠️ Subscription update skipped: no userId in metadata');
        return;
      }

      const subscription = await this.getOrCreateSubscription(userId);
      const plan = stripeSubscription.metadata?.plan as PlanType || PlanType.PRO;

      subscription.stripeSubscriptionId = stripeSubscription.id;
      subscription.plan = plan;
      subscription.status = this.mapStripeStatus(stripeSubscription.status);
      subscription.currentPeriodStart = stripeSubscription.current_period_start
        ? new Date(stripeSubscription.current_period_start * 1000)
        : null;
      subscription.currentPeriodEnd = stripeSubscription.current_period_end
        ? new Date(stripeSubscription.current_period_end * 1000)
        : null;
      subscription.cancelAtPeriodEnd = stripeSubscription.cancel_at_period_end || false;

      await this.subscriptionRepository.save(subscription);

      // Sync User.plan field
      const user = await this.userRepository.findOne({ where: { id: userId } });
      if (user) {
        user.plan = plan as any;
        await this.userRepository.save(user);
        console.log(`✅ Updated user ${userId} to ${plan} plan`);
      }
    } catch (error) {
      console.error('❌ Failed to handle subscription update:', error);
      throw error; // Re-throw to return 500 for Stripe retry
    }
  }

  private async handleSubscriptionDeleted(stripeSubscription: any): Promise<void> {
    try {
      const userId = stripeSubscription.metadata?.userId;
      if (!userId) {
        console.log('⚠️ Subscription deletion skipped: no userId in metadata');
        return;
      }

      const subscription = await this.getOrCreateSubscription(userId);

      subscription.plan = PlanType.FREE;
      subscription.status = SubscriptionStatus.CANCELED;
      subscription.stripeSubscriptionId = null;
      subscription.currentPeriodStart = null;
      subscription.currentPeriodEnd = null;
      subscription.cancelAtPeriodEnd = false;

      await this.subscriptionRepository.save(subscription);

      // Sync User.plan field
      const user = await this.userRepository.findOne({ where: { id: userId } });
      if (user) {
        user.plan = PlanType.FREE as any;
        await this.userRepository.save(user);
        console.log(`✅ Downgraded user ${userId} to free plan`);
      }
    } catch (error) {
      console.error('❌ Failed to handle subscription deletion:', error);
      throw error; // Re-throw to return 500 for Stripe retry
    }
  }

  private async handlePaymentSucceeded(invoice: any): Promise<void> {
    const customerId = invoice.customer as string;

    const subscription = await this.subscriptionRepository.findOne({
      where: { stripeCustomerId: customerId },
    });

    if (subscription) {
      subscription.metadata = {
        ...subscription.metadata,
        lastPaymentAmount: invoice.amount_paid / 100,
        lastPaymentDate: new Date(),
      };
      await this.subscriptionRepository.save(subscription);

      // Log invoice record
      await this.createInvoiceLog({
        userId: subscription.userId,
        stripeInvoiceId: invoice.id,
        stripeSubscriptionId: invoice.subscription ? (invoice.subscription as string) : null,
        amount: invoice.amount_paid / 100,
        currency: invoice.currency,
        status: 'paid',
        hostedInvoiceUrl: invoice.hosted_invoice_url,
        invoicePdf: invoice.invoice_pdf,
        periodStart: new Date(invoice.period_start * 1000),
        periodEnd: new Date(invoice.period_end * 1000),
        paidAt: invoice.status_transitions?.paid_at ? new Date(invoice.status_transitions.paid_at * 1000) : new Date(),
        metadata: invoice.metadata,
      });
    }
  }

  private async handlePaymentFailed(invoice: any): Promise<void> {
    const customerId = invoice.customer as string;

    const subscription = await this.subscriptionRepository.findOne({
      where: { stripeCustomerId: customerId },
    });

    if (subscription) {
      subscription.status = SubscriptionStatus.PAST_DUE;
      await this.subscriptionRepository.save(subscription);

      // Log failed invoice
      await this.createInvoiceLog({
        userId: subscription.userId,
        stripeInvoiceId: invoice.id,
        stripeSubscriptionId: invoice.subscription ? (invoice.subscription as string) : null,
        amount: invoice.amount_due / 100,
        currency: invoice.currency,
        status: 'failed',
        hostedInvoiceUrl: invoice.hosted_invoice_url,
        invoicePdf: invoice.invoice_pdf,
        periodStart: new Date(invoice.period_start * 1000),
        periodEnd: new Date(invoice.period_end * 1000),
        paidAt: null,
        metadata: { error: invoice.last_finalization_error?.message },
      });
    }
  }

  private mapStripeStatus(status: string): SubscriptionStatus {
    const statusMap: Record<string, SubscriptionStatus> = {
      active: SubscriptionStatus.ACTIVE,
      canceled: SubscriptionStatus.CANCELED,
      past_due: SubscriptionStatus.PAST_DUE,
      unpaid: SubscriptionStatus.UNPAID,
      trialing: SubscriptionStatus.TRIALING,
      incomplete: SubscriptionStatus.UNPAID,
      incomplete_expired: SubscriptionStatus.CANCELED,
      paused: SubscriptionStatus.CANCELED,
    };

    return statusMap[status] || SubscriptionStatus.ACTIVE;
  }

  async getPlanLimits(userId: string): Promise<any> {
    const subscription = await this.getSubscription(userId);
    const limits = this.configService.get(`stripe.limits.${subscription.plan}`);
    
    return {
      plan: subscription.plan,
      status: subscription.status,
      limits,
      currentPeriodEnd: subscription.currentPeriodEnd,
      cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
    };
  }

  async checkFeatureAccess(userId: string, feature: string): Promise<boolean> {
    const subscription = await this.getSubscription(userId);
    const limits = this.configService.get(`stripe.limits.${subscription.plan}`);

    return limits?.[feature] ?? false;
  }

  async getUsageStats(userId: string): Promise<any> {
    const subscription = await this.getSubscription(userId);
    const limits = this.configService.get(`stripe.limits.${subscription.plan}`);

    // Get actual usage
    const formsUsed = await this.formRepository.count({
      where: { userId },
    });

    return {
      plan: subscription.plan,
      status: subscription.status,
      formsUsed,
      formsLimit: limits?.forms ?? 0,
      responsesPerFormLimit: limits?.responsesPerForm ?? 0,
      fileUploadSizeMB: limits?.fileUploadSize ?? 0,
      features: {
        customThemes: limits?.customThemes ?? false,
        passwordProtection: limits?.passwordProtection ?? false,
        analytics: limits?.analytics ?? false,
        removeWatermark: limits?.removeWatermark ?? false,
      },
    };
  }

  private async createInvoiceLog(data: {
    userId: string;
    stripeInvoiceId: string;
    stripeSubscriptionId: string | null;
    amount: number;
    currency: string;
    status: string;
    hostedInvoiceUrl?: string;
    invoicePdf?: string;
    periodStart?: Date;
    periodEnd?: Date;
    paidAt?: Date;
    metadata?: any;
  }): Promise<Invoice> {
    try {
      // Check if invoice already exists to avoid duplicates
      const existing = await this.invoiceRepository.findOne({
        where: { stripeInvoiceId: data.stripeInvoiceId },
      });

      if (existing) {
        // Update existing invoice
        Object.assign(existing, data);
        return await this.invoiceRepository.save(existing);
      }

      // Create new invoice
      const invoice = this.invoiceRepository.create(data);
      return await this.invoiceRepository.save(invoice);
    } catch (error) {
      console.error('Failed to log invoice:', error);
      throw error;
    }
  }

  async getUserInvoices(userId: string): Promise<Invoice[]> {
    return this.invoiceRepository.find({
      where: { userId },
      order: { createdAt: 'DESC' },
      take: 50, // Last 50 invoices
    });
  }

  async verifyCheckoutSession(userId: string, sessionId: string): Promise<any> {
    if (!this.stripe) {
      throw new BadRequestException('Stripe is not configured');
    }

    try {
      // Retrieve the checkout session from Stripe
      const session = await this.stripe.checkout.sessions.retrieve(sessionId, {
        expand: ['subscription'],
      });

      // Verify the session belongs to this user
      if (session.metadata?.userId !== userId) {
        throw new BadRequestException('Invalid session');
      }

      // Get subscription details from database
      let subscription = null;
      let stripeSubscription = null;

      if (session.payment_status === 'paid' && session.subscription) {
        // Try to get from database (webhook may have processed)
        subscription = await this.subscriptionRepository.findOne({
          where: { stripeSubscriptionId: session.subscription as string },
        });

        // If not in database yet (webhook delayed), get from Stripe API
        if (!subscription && typeof session.subscription === 'object') {
          stripeSubscription = session.subscription;
        } else if (!subscription) {
          stripeSubscription = await this.stripe.subscriptions.retrieve(session.subscription as string);
        }
      }

      return {
        sessionId: session.id,
        paymentStatus: session.payment_status,
        status: session.status,
        plan: subscription?.plan || stripeSubscription?.metadata?.plan || session.metadata?.plan,
        amount: session.amount_total ? session.amount_total / 100 : 0,
        currency: session.currency,
        customerEmail: session.customer_details?.email,
        subscription: subscription ? {
          id: subscription.id,
          plan: subscription.plan,
          status: subscription.status,
          webhookProcessed: true,
        } : stripeSubscription ? {
          id: stripeSubscription.id,
          plan: stripeSubscription.metadata?.plan,
          status: stripeSubscription.status,
          webhookProcessed: false,
        } : null,
      };
    } catch (error: any) {
      console.error('Failed to verify checkout session:', error);
      throw new BadRequestException('Failed to verify session: ' + error.message);
    }
  }
}

