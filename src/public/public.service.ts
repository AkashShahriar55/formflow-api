import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Form, FormStatus, SpamProtectionType } from '../forms/form.entity';
import { Response } from '../responses/response.entity';
import { FormsService } from '../forms/forms.service';
import { WebhooksService } from '../webhooks/webhooks.service';
import { UsersService } from '../users/users.service';
import { EmailService } from '../email/email.service';
import { SubmitResponseDto } from './dto/submit-response.dto';

@Injectable()
export class PublicService {
  constructor(
    private configService: ConfigService,
    @InjectRepository(Form)
    private formsRepository: Repository<Form>,
    @InjectRepository(Response)
    private responsesRepository: Repository<Response>,
    private formsService: FormsService,
    private webhooksService: WebhooksService,
    private usersService: UsersService,
    private emailService: EmailService,
  ) {}

  async getFormBySlug(slug: string): Promise<Partial<Form> & { isPasswordProtected: boolean; acceptingResponses: boolean; notAcceptingReason?: string }> {
    let form = await this.formsRepository.findOne({ where: { slug } });

    if (!form || form.status === FormStatus.DRAFT) {
      throw new NotFoundException('Form not found or not published');
    }

    const now = new Date();
    if (form.scheduledEnd && new Date(form.scheduledEnd) < now && form.status === FormStatus.PUBLISHED) {
      form.status = FormStatus.CLOSED;
      await this.formsRepository.save(form);
    }

    const acceptCheck = this.formsService.isFormAcceptingResponses(form);

    if (form.status === FormStatus.PUBLISHED) {
      await this.formsService.incrementViewCount(slug);
    }

    const { userId, passwordHash, ...publicForm } = form;
    const result = publicForm as Partial<Form> & { isPasswordProtected: boolean; acceptingResponses: boolean; notAcceptingReason?: string };
    result.isPasswordProtected = form.isPasswordProtected;
    result.acceptingResponses = acceptCheck.accept;
    result.notAcceptingReason = acceptCheck.reason;
    if (form.publishedSchema) {
      result.schema = form.publishedSchema;
    }
    return result;
  }

  async verifyFormPassword(slug: string, password: string): Promise<boolean> {
    return this.formsService.verifyPassword(slug, password);
  }

  async isFormPasswordProtected(slug: string): Promise<boolean> {
    const form = await this.formsRepository.findOne({
      where: { slug, status: FormStatus.PUBLISHED },
      select: ['isPasswordProtected'],
    });

    if (!form) {
      throw new NotFoundException('Form not found or not published');
    }

    return form.isPasswordProtected;
  }

  async submitResponse(slug: string, submitResponseDto: SubmitResponseDto, ipAddress?: string): Promise<Response> {
    const form = await this.formsRepository.findOne({
      where: { slug, status: FormStatus.PUBLISHED },
    });

    if (!form) {
      throw new NotFoundException('Form not found or not published');
    }

    const acceptCheck = this.formsService.isFormAcceptingResponses(form);
    if (!acceptCheck.accept) {
      throw new BadRequestException(acceptCheck.reason || 'This form is no longer accepting responses');
    }

    const spamSettings = form.settings?.spamProtection;
    if (spamSettings?.enabled) {
      if (spamSettings.type === 'honeypot') {
        const honeypotValue = submitResponseDto._honeypot?.trim() ?? '';
        if (honeypotValue.length > 0) {
          throw new BadRequestException('Invalid submission');
        }
      }
      if ((spamSettings.type === 'recaptcha' || spamSettings.type === 'turnstile') && spamSettings.siteKey) {
        const token = submitResponseDto._captchaToken;
        if (!token) {
          throw new BadRequestException('Captcha verification required');
        }
        const isValid = await this.verifyCaptchaToken(spamSettings.type, token);
        if (!isValid) {
          throw new BadRequestException('Captcha verification failed');
        }
      }
    }

    const answers = { ...submitResponseDto.answers };
    delete answers._honeypot;
    delete answers._captchaToken;

    let savedResponse: Response;
    if (submitResponseDto.responseId) {
      const existing = await this.responsesRepository.findOne({
        where: { id: submitResponseDto.responseId, formId: form.id },
      });
      if (!existing) throw new BadRequestException('Invalid response session');
      existing.answers = { ...existing.answers, ...answers };
      existing.isComplete = true;
      existing.submittedAt = new Date();
      existing.metadata = { ...existing.metadata, completedAt: new Date(), ipAddress };
      savedResponse = await this.responsesRepository.save(existing);
    } else {
      const response = this.responsesRepository.create({
        formId: form.id,
        answers,
        metadata: {
          ...submitResponseDto.metadata,
          ipAddress,
          startedAt: new Date(),
          completedAt: new Date(),
        },
        isComplete: true,
        submittedAt: new Date(),
      });
      savedResponse = await this.responsesRepository.save(response);
    }

    await this.formsService.incrementResponseCount(form.id);
    this.webhooksService.deliverSubmission(form.id, {
      id: savedResponse.id,
      answers: savedResponse.answers,
      submittedAt: savedResponse.submittedAt,
    }).catch(() => {});

    // Notify form owner (non-blocking — don't fail submission if email fails)
    this.usersService.findById(form.userId).then((owner) => {
      if (owner) {
        this.emailService.sendResponseNotification(owner.email, form.title, form.id).catch(() => {});
      }
    }).catch(() => {});

    return savedResponse;
  }

  async startResponse(slug: string, ipAddress?: string): Promise<{ responseId: string }> {
    const form = await this.formsRepository.findOne({
      where: { slug, status: FormStatus.PUBLISHED },
    });
    if (!form) throw new NotFoundException('Form not found or not published');
    const acceptCheck = this.formsService.isFormAcceptingResponses(form);
    if (!acceptCheck.accept) {
      throw new BadRequestException(acceptCheck.reason || 'Form not accepting responses');
    }
    const response = await this.responsesRepository.save(
      this.responsesRepository.create({
        formId: form.id,
        answers: {},
        metadata: { startedAt: new Date(), ipAddress },
        isComplete: false,
      }),
    );
    return { responseId: response.id };
  }

  async updatePartialResponse(slug: string, responseId: string, answers: Record<string, unknown>): Promise<Response> {
    const form = await this.formsRepository.findOne({ where: { slug, status: FormStatus.PUBLISHED } });
    if (!form) throw new NotFoundException('Form not found');
    const response = await this.responsesRepository.findOne({
      where: { id: responseId, formId: form.id },
    });
    if (!response || response.isComplete) throw new BadRequestException('Invalid or already completed response');
    response.answers = { ...response.answers, ...answers };
    return this.responsesRepository.save(response);
  }

  private async verifyCaptchaToken(type: SpamProtectionType, token: string): Promise<boolean> {
    if (!token?.trim()) return false;
    try {
      if (type === 'recaptcha') {
        const secret = this.configService.get<string>('RECAPTCHA_SECRET');
        if (!secret) return true;
        const res = await fetch('https://www.google.com/recaptcha/api/siteverify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ secret, response: token }),
        });
        const data = await res.json();
        return data?.success === true;
      }
      if (type === 'turnstile') {
        const secret = this.configService.get<string>('TURNSTILE_SECRET');
        if (!secret) return true;
        const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ secret, response: token }),
        });
        const data = await res.json();
        return data?.success === true;
      }
    } catch {
      return false;
    }
    return false;
  }
}
