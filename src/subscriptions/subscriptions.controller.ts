import {
  Controller,
  Get,
  Post,
  Body,
  UseGuards,
  Request,
  RawBodyRequest,
  Req,
  Headers,
  BadRequestException,
  Param,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request as ExpressRequest } from 'express';
import { SubscriptionsService } from './subscriptions.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

// Dynamic import for Stripe to avoid TypeScript errors if package not installed
let StripeLib: any = null;
try {
  StripeLib = require('stripe');
} catch (e) {
  console.warn('Stripe package not installed in controller.');
}

type StripeInstance = any;

@Controller('subscriptions')
export class SubscriptionsController {
  private stripe: StripeInstance | null = null;

  constructor(
    private subscriptionsService: SubscriptionsService,
    private configService: ConfigService,
  ) {
    this.initializeStripe();
  }

  private initializeStripe() {
    const stripeSecretKey = 
      this.configService.get<string>('STRIPE_SECRET_KEY') || 
      process.env.STRIPE_SECRET_KEY;
    
    if (!stripeSecretKey || stripeSecretKey === 'sk_test_...' || stripeSecretKey.includes('...')) {
      console.warn('STRIPE_SECRET_KEY is not properly set in controller');
      return;
    }

    if (!StripeLib) {
      console.error('Stripe package is not installed in controller.');
      return;
    }

    try {
      this.stripe = new StripeLib(stripeSecretKey, {
        apiVersion: '2023-10-16',
      });
    } catch (error: any) {
      console.error('Failed to initialize Stripe in controller:', error.message);
      this.stripe = null;
    }
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  async getSubscription(@Request() req) {
    return this.subscriptionsService.getSubscription(req.user.id);
  }

  @Get('limits')
  @UseGuards(JwtAuthGuard)
  async getPlanLimits(@Request() req) {
    return this.subscriptionsService.getPlanLimits(req.user.id);
  }

  @Get('usage')
  @UseGuards(JwtAuthGuard)
  async getUsageStats(@Request() req) {
    return this.subscriptionsService.getUsageStats(req.user.id);
  }

  @Get('invoices')
  @UseGuards(JwtAuthGuard)
  async getInvoices(@Request() req) {
    return this.subscriptionsService.getUserInvoices(req.user.id);
  }

  @Get('verify-session/:sessionId')
  @UseGuards(JwtAuthGuard)
  async verifyCheckoutSession(@Request() req, @Param('sessionId') sessionId: string) {
    return this.subscriptionsService.verifyCheckoutSession(req.user.id, sessionId);
  }

  @Post('checkout')
  @UseGuards(JwtAuthGuard)
  async createCheckoutSession(
    @Request() req,
    @Body() body: { plan: 'pro' | 'business'; successUrl: string; cancelUrl: string },
  ) {
    return this.subscriptionsService.createCheckoutSession(
      req.user.id,
      body.plan,
      body.successUrl,
      body.cancelUrl,
    );
  }

  @Post('portal')
  @UseGuards(JwtAuthGuard)
  async createPortalSession(
    @Request() req,
    @Body() body: { returnUrl: string },
  ) {
    return this.subscriptionsService.createPortalSession(req.user.id, body.returnUrl);
  }

  @Post('webhook')
  async handleWebhook(
    @Req() req: RawBodyRequest<ExpressRequest>,
    @Headers('stripe-signature') signature: string,
  ) {
    if (!this.stripe) {
      throw new BadRequestException('Stripe is not configured');
    }

    const webhookSecret = this.configService.get<string>('STRIPE_WEBHOOK_SECRET');
    if (!webhookSecret) {
      throw new BadRequestException('Webhook secret is not configured');
    }

    let event: any;

    try {
      event = this.stripe.webhooks.constructEvent(
        req.rawBody!,
        signature,
        webhookSecret,
      );
    } catch (err: any) {
      console.error('Webhook signature verification failed:', err);
      throw new BadRequestException(`Webhook Error: ${err.message}`);
    }

    await this.subscriptionsService.handleWebhookEvent(event);

    return { received: true };
  }

  @Get('debug')
  @UseGuards(JwtAuthGuard)
  async debugConfig(@Request() req) {
    const secretKey = this.configService.get<string>('STRIPE_SECRET_KEY') || process.env.STRIPE_SECRET_KEY;
    const publishableKey = this.configService.get<string>('STRIPE_PUBLISHABLE_KEY') || process.env.STRIPE_PUBLISHABLE_KEY;
    const proPrice = this.configService.get<string>('STRIPE_PRICE_PRO') || process.env.STRIPE_PRICE_PRO;
    const businessPrice = this.configService.get<string>('STRIPE_PRICE_BUSINESS') || process.env.STRIPE_PRICE_BUSINESS;
    
    let stripeInstalled = false;
    let stripeInitialized = false;
    try {
      require.resolve('stripe');
      stripeInstalled = true;
      stripeInitialized = !!this.stripe;
    } catch (e) {
      stripeInstalled = false;
    }

    return {
      stripeInstalled,
      stripeInitialized,
      hasSecretKey: !!secretKey && !secretKey.includes('...'),
      hasPublishableKey: !!publishableKey && !publishableKey.includes('...'),
      hasProPrice: !!proPrice,
      hasBusinessPrice: !!businessPrice,
      secretKeyPrefix: secretKey ? secretKey.substring(0, 20) + '...' : 'NOT SET',
      publishableKeyPrefix: publishableKey ? publishableKey.substring(0, 20) + '...' : 'NOT SET',
      proPriceId: proPrice || 'NOT SET',
      businessPriceId: businessPrice || 'NOT SET',
    };
  }

  @Get('config')
  async getPublicConfig() {
    const publishableKey = 
      this.configService.get<string>('STRIPE_PUBLISHABLE_KEY') || 
      process.env.STRIPE_PUBLISHABLE_KEY;
    
    const proPriceId = 
      this.configService.get<string>('STRIPE_PRICE_PRO') || 
      process.env.STRIPE_PRICE_PRO;
    
    const businessPriceId = 
      this.configService.get<string>('STRIPE_PRICE_BUSINESS') || 
      process.env.STRIPE_PRICE_BUSINESS;

    return {
      publishableKey,
      plans: {
        pro: {
          name: 'Pro',
          price: 19,
          priceId: proPriceId,
          features: [
            '25 forms',
            '1,000 responses per form',
            'Custom themes',
            'Password protection',
            'Analytics dashboard',
            'Remove watermark',
            '25MB file uploads',
            'Priority support',
          ],
        },
        business: {
          name: 'Business',
          price: 49,
          priceId: businessPriceId,
          features: [
            'Unlimited forms',
            'Unlimited responses',
            'Custom themes',
            'Password protection',
            'Advanced analytics',
            'Remove watermark',
            '100MB file uploads',
            'Priority support',
            'API access',
            'Team collaboration',
          ],
        },
      },
    };
  }
}

