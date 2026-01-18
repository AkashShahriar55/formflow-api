import { registerAs } from '@nestjs/config';

export default registerAs('stripe', () => ({
  secretKey: process.env.STRIPE_SECRET_KEY,
  webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
  publishableKey: process.env.STRIPE_PUBLISHABLE_KEY,
  prices: {
    free: null,
    // New price IDs
    starter_monthly: process.env.STRIPE_PRICE_STARTER_MONTHLY,
    starter_yearly: process.env.STRIPE_PRICE_STARTER_YEARLY,
    premium_monthly: process.env.STRIPE_PRICE_PREMIUM_MONTHLY,
    premium_yearly: process.env.STRIPE_PRICE_PREMIUM_YEARLY,
    // Legacy price IDs for existing subscriptions
    pro: process.env.STRIPE_PRICE_PRO || 'price_pro_monthly',
    business: process.env.STRIPE_PRICE_BUSINESS || 'price_business_monthly',
  },
  // Plan limits
  limits: {
    free: {
      forms: 3,
      responsesPerForm: 100,
      fileUploadSize: 5, // MB
      customThemes: false,
      passwordProtection: false,
      analytics: false,
      removeWatermark: false,
    },
    starter: {
      forms: 10,
      responsesPerForm: 5000,
      fileUploadSize: 25, // MB
      customThemes: true,
      passwordProtection: true,
      analytics: true,
      removeWatermark: true,
    },
    premium: {
      forms: -1, // unlimited
      responsesPerForm: -1, // unlimited
      fileUploadSize: 100, // MB
      customThemes: true,
      passwordProtection: true,
      analytics: true,
      removeWatermark: true,
    },
    // Legacy plan limits for existing subscriptions
    pro: {
      forms: 25,
      responsesPerForm: 1000,
      fileUploadSize: 25, // MB
      customThemes: true,
      passwordProtection: true,
      analytics: true,
      removeWatermark: true,
    },
    business: {
      forms: -1, // unlimited
      responsesPerForm: -1, // unlimited
      fileUploadSize: 100, // MB
      customThemes: true,
      passwordProtection: true,
      analytics: true,
      removeWatermark: true,
    },
  },
}));

