import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as crypto from 'crypto';
import { Webhook } from './webhook.entity';
import { WebhookLog } from './webhook-log.entity';
import { FormsService } from '../forms/forms.service';

@Injectable()
export class WebhooksService {
  constructor(
    @InjectRepository(Webhook)
    private webhookRepo: Repository<Webhook>,
    @InjectRepository(WebhookLog)
    private webhookLogRepo: Repository<WebhookLog>,
    private formsService: FormsService,
  ) {}

  async create(formId: string, userId: string, url: string, events: string[]): Promise<Webhook> {
    await this.formsService.findOne(formId, userId);
    const secret = crypto.randomBytes(32).toString('hex');
    const hook = this.webhookRepo.create({ formId, url, secret, events });
    return this.webhookRepo.save(hook);
  }

  async findAll(formId: string, userId: string): Promise<Webhook[]> {
    await this.formsService.findOne(formId, userId);
    return this.webhookRepo.find({ where: { formId }, order: { createdAt: 'DESC' } });
  }

  async findOne(id: string, formId: string, userId: string): Promise<Webhook> {
    await this.formsService.findOne(formId, userId);
    const w = await this.webhookRepo.findOne({ where: { id, formId } });
    if (!w) throw new NotFoundException('Webhook not found');
    return w;
  }

  async update(id: string, formId: string, userId: string, updates: Partial<Pick<Webhook, 'url' | 'events' | 'isActive'>>): Promise<Webhook> {
    const w = await this.findOne(id, formId, userId);
    Object.assign(w, updates);
    return this.webhookRepo.save(w);
  }

  async delete(id: string, formId: string, userId: string): Promise<void> {
    const w = await this.findOne(id, formId, userId);
    await this.webhookRepo.remove(w);
  }

  async getLogs(webhookId: string, formId: string, userId: string, take = 50): Promise<WebhookLog[]> {
    await this.findOne(webhookId, formId, userId);
    return this.webhookLogRepo.find({
      where: { webhookId },
      order: { createdAt: 'DESC' },
      take,
    });
  }

  async triggerTest(webhookId: string, formId: string, userId: string): Promise<WebhookLog> {
    const w = await this.findOne(webhookId, formId, userId);
    const payload = { event: 'submission.created', formId, test: true, timestamp: new Date().toISOString() };
    return this.deliver(w, payload);
  }

  async deliverSubmission(formId: string, response: { id: string; answers: Record<string, unknown>; submittedAt: Date }): Promise<void> {
    const hooks = await this.webhookRepo.find({ where: { formId, isActive: true } });
    const payload = { event: 'submission.created', formId, response };
    for (const w of hooks) {
      if (w.events.includes('submission.created')) {
        this.deliverWithRetry(w, payload, 0);
      }
    }
  }

  private deliverWithRetry(webhook: Webhook, payload: Record<string, unknown>, attempt: number): void {
    this.deliver(webhook, payload)
      .then((log) => {
        if (!log.success && attempt < 3) {
          const delay = Math.pow(2, attempt) * 1000;
          setTimeout(() => this.deliverWithRetry(webhook, payload, attempt + 1), delay);
        } else if (!log.success && attempt >= 3) {
          this.webhookRepo.update(webhook.id, { isActive: false }).catch(() => {});
        }
      })
      .catch(() => {});
  }

  private async deliver(webhook: Webhook, payload: Record<string, unknown>): Promise<WebhookLog> {
    const body = JSON.stringify(payload);
    const signature = crypto.createHmac('sha256', webhook.secret).update(body).digest('hex');
    const start = Date.now();
    let statusCode: number | null = null;
    let responseText: string | null = null;
    let success = false;
    let errorMessage: string | null = null;
    try {
      const res = await fetch(webhook.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-FormFlow-Signature': `sha256=${signature}`,
        },
        body,
      });
      statusCode = res.status;
      responseText = await res.text().then((t) => t.slice(0, 2000));
      success = res.ok;
    } catch (err: any) {
      errorMessage = err?.message || 'Request failed';
    }
    const duration = Date.now() - start;
    const log = this.webhookLogRepo.create({
      webhookId: webhook.id,
      event: (payload.event as string) || 'submission.created',
      payload,
      statusCode,
      response: responseText,
      duration,
      success,
      errorMessage,
    });
    await this.webhookLogRepo.save(log);
    webhook.lastTriggeredAt = new Date();
    if (!success) webhook.failureCount += 1;
    await this.webhookRepo.save(webhook);
    return log;
  }
}
