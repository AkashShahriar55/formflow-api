import { Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private transporter: nodemailer.Transporter | null = null;

  constructor() {
    if (process.env.SMTP_HOST) {
      this.transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: parseInt(process.env.SMTP_PORT || '587'),
        secure: process.env.SMTP_SECURE === 'true',
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
      });
    } else {
      this.logger.warn('SMTP_HOST not set — email sending is disabled');
    }
  }

  async sendPasswordReset(to: string, resetUrl: string): Promise<void> {
    if (!this.transporter) {
      this.logger.warn(`[DEV] Password reset email to ${to}: ${resetUrl}`);
      return;
    }
    await this.transporter.sendMail({
      from: process.env.SMTP_FROM || 'noreply@formflow.io',
      to,
      subject: 'Reset your FormFlow password',
      html: `
        <div style="font-family: Inter, sans-serif; max-width: 560px; margin: 0 auto; padding: 40px 20px; background: #020617; color: #e2e8f0;">
          <div style="margin-bottom: 32px;">
            <span style="font-size: 22px; font-weight: 700; color: #ffffff;">FormFlow</span>
          </div>
          <h1 style="font-size: 24px; font-weight: 700; color: #ffffff; margin-bottom: 16px;">Reset your password</h1>
          <p style="color: #94a3b8; margin-bottom: 24px; line-height: 1.6;">
            We received a request to reset your password. Click the button below to choose a new one. This link expires in 1 hour.
          </p>
          <a href="${resetUrl}" style="display: inline-block; background: #4f46e5; color: #ffffff; padding: 14px 28px; border-radius: 8px; text-decoration: none; font-weight: 600; font-size: 15px; margin-bottom: 24px;">
            Reset Password
          </a>
          <p style="color: #64748b; font-size: 13px; line-height: 1.6;">
            If you didn't request this, you can safely ignore this email. Your password will not change.
          </p>
          <p style="color: #64748b; font-size: 12px; margin-top: 32px; padding-top: 24px; border-top: 1px solid rgba(255,255,255,0.08);">
            Or copy and paste this URL: ${resetUrl}
          </p>
        </div>
      `,
    });
  }

  async sendResponseNotification(to: string, formTitle: string, formId: string): Promise<void> {
    if (!this.transporter) {
      this.logger.warn(`[DEV] New response notification to ${to} for form "${formTitle}"`);
      return;
    }
    const dashboardUrl = `${process.env.FRONTEND_URL || 'http://localhost:5173'}/forms/${formId}/responses`;
    await this.transporter.sendMail({
      from: process.env.SMTP_FROM || 'noreply@formflow.io',
      to,
      subject: `New response on "${formTitle}"`,
      html: `
        <div style="font-family: Inter, sans-serif; max-width: 560px; margin: 0 auto; padding: 40px 20px; background: #020617; color: #e2e8f0;">
          <div style="margin-bottom: 32px;">
            <span style="font-size: 22px; font-weight: 700; color: #ffffff;">FormFlow</span>
          </div>
          <h1 style="font-size: 24px; font-weight: 700; color: #ffffff; margin-bottom: 16px;">You got a new response!</h1>
          <p style="color: #94a3b8; margin-bottom: 24px; line-height: 1.6;">
            Someone just submitted your form <strong style="color: #ffffff;">${formTitle}</strong>.
          </p>
          <a href="${dashboardUrl}" style="display: inline-block; background: #4f46e5; color: #ffffff; padding: 14px 28px; border-radius: 8px; text-decoration: none; font-weight: 600; font-size: 15px; margin-bottom: 24px;">
            View Response
          </a>
          <p style="color: #64748b; font-size: 12px; margin-top: 32px; padding-top: 24px; border-top: 1px solid rgba(255,255,255,0.08);">
            You're receiving this because you own a FormFlow form. To stop these notifications, update your account settings.
          </p>
        </div>
      `,
    });
  }

  async sendWelcome(to: string, name: string): Promise<void> {
    if (!this.transporter) {
      this.logger.warn(`[DEV] Welcome email to ${to}`);
      return;
    }
    await this.transporter.sendMail({
      from: process.env.SMTP_FROM || 'noreply@formflow.io',
      to,
      subject: 'Welcome to FormFlow!',
      html: `
        <div style="font-family: Inter, sans-serif; max-width: 560px; margin: 0 auto; padding: 40px 20px; background: #020617; color: #e2e8f0;">
          <div style="margin-bottom: 32px;">
            <span style="font-size: 22px; font-weight: 700; color: #ffffff;">FormFlow</span>
          </div>
          <h1 style="font-size: 24px; font-weight: 700; color: #ffffff; margin-bottom: 16px;">Welcome, ${name}! 🎉</h1>
          <p style="color: #94a3b8; margin-bottom: 24px; line-height: 1.6;">
            You're all set! Start building beautiful, conversational forms that people actually enjoy filling out.
          </p>
          <a href="${process.env.FRONTEND_URL || 'http://localhost:5173'}/dashboard" style="display: inline-block; background: #4f46e5; color: #ffffff; padding: 14px 28px; border-radius: 8px; text-decoration: none; font-weight: 600; font-size: 15px; margin-bottom: 32px;">
            Go to Dashboard
          </a>
          <p style="color: #64748b; font-size: 13px; line-height: 1.6;">
            Have questions? Just reply to this email — we're happy to help.
          </p>
        </div>
      `,
    });
  }
}
