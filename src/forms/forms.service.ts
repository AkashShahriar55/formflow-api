import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { Form, FormSchema, FormStatus } from './form.entity';
import { FormVersion } from './form-version.entity';
import { CreateFormDto } from './dto/create-form.dto';
import { UpdateFormDto } from './dto/update-form.dto';
import { migrateSchema } from './schema/migrateSchema';
import { flattenFields } from './schema/flattenFields';
import { PlanEnforcementService } from '../subscriptions/plan-enforcement.service';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class FormsService {
  constructor(
    @InjectRepository(Form)
    private formsRepository: Repository<Form>,
    @InjectRepository(FormVersion)
    private formVersionRepository: Repository<FormVersion>,
    private planEnforcementService: PlanEnforcementService,
    private auditService: AuditService,
  ) {}

  async create(userId: string, createFormDto: CreateFormDto): Promise<Form> {
    // Check form limit BEFORE creating
    const canCreate = await this.planEnforcementService.canCreateForm(userId);

    if (!canCreate.allowed) {
      throw new ForbiddenException({
        message: `Form limit reached: ${canCreate.currentCount}/${canCreate.limit} forms`,
        statusCode: 403,
        error: 'FORM_LIMIT_EXCEEDED',
        upgrade: true,
        currentCount: canCreate.currentCount,
        limit: canCreate.limit,
      });
    }

    const form = this.formsRepository.create({
      ...createFormDto,
      userId,
    });

    const saved = await this.formsRepository.save(form);
    this.auditService.log(null, userId, 'form.created', 'form', saved.id, { title: saved.title }).catch(() => {});
    return saved;
  }

  async findAll(userId: string): Promise<Form[]> {
    const forms = await this.formsRepository.find({
      where: { userId },
      order: { updatedAt: 'DESC' },
    });
    // Migrate legacy schemas
    forms.forEach((form) => {
      form.schema = migrateSchema(form.schema);
    });
    return forms;
  }

  async findOne(id: string, userId: string): Promise<Form> {
    const form = await this.formsRepository.findOne({
      where: { id, userId },
    });

    if (!form) {
      throw new NotFoundException('Form not found');
    }

    // Migrate legacy schema
    form.schema = migrateSchema(form.schema);
    return form;
  }

  async update(id: string, userId: string, updateFormDto: UpdateFormDto): Promise<Form> {
    const form = await this.findOne(id, userId);

    const { scheduledStart, scheduledEnd, ...rest } = updateFormDto;
    Object.assign(form, rest);
    
    // Migrate schema if provided
    if (rest.schema) {
      form.schema = migrateSchema(rest.schema);
    }
    
    if (scheduledStart !== undefined) {
      form.scheduledStart = scheduledStart ? new Date(scheduledStart) : null;
    }
    if (scheduledEnd !== undefined) {
      form.scheduledEnd = scheduledEnd ? new Date(scheduledEnd) : null;
    }
    
    return this.formsRepository.save(form);
  }

  isFormAcceptingResponses(form: Form): { accept: boolean; reason?: string } {
    const now = new Date();
    if (form.status === FormStatus.CLOSED) {
      return { accept: false, reason: 'This form is no longer accepting responses' };
    }
    if (form.scheduledStart && new Date(form.scheduledStart) > now) {
      return { accept: false, reason: 'This form has not started yet' };
    }
    if (form.scheduledEnd && new Date(form.scheduledEnd) < now) {
      return { accept: false, reason: 'This form has ended' };
    }
    if (form.closeOnLimit && form.maxResponses != null && form.responseCount >= form.maxResponses) {
      return { accept: false, reason: 'This form has reached the maximum number of responses' };
    }
    return { accept: true };
  }

  async delete(id: string, userId: string): Promise<void> {
    const form = await this.findOne(id, userId);
    await this.formsRepository.remove(form);
    this.auditService.log(null, userId, 'form.deleted', 'form', id, { title: form.title }).catch(() => {});
  }

  async publish(id: string, userId: string): Promise<Form> {
    const form = await this.findOne(id, userId);

    if (flattenFields(form.schema).length === 0) {
      throw new ForbiddenException('Cannot publish form without fields');
    }

    form.publishedSchema = JSON.parse(JSON.stringify(form.schema));
    form.publishedAt = new Date();
    form.version = (form.version || 1) + 1;
    form.status = FormStatus.PUBLISHED;

    const savedForm = await this.formsRepository.save(form);

    await this.formVersionRepository.save(
      this.formVersionRepository.create({
        formId: savedForm.id,
        version: savedForm.version,
        schema: savedForm.publishedSchema,
      }),
    );

    this.auditService.log(null, userId, 'form.published', 'form', savedForm.id, { version: savedForm.version }).catch(() => {});
    return savedForm;
  }

  async getVersionHistory(id: string, userId: string): Promise<FormVersion[]> {
    await this.findOne(id, userId);
    return this.formVersionRepository.find({
      where: { formId: id },
      order: { version: 'DESC' },
      take: 20,
    });
  }

  async rollback(id: string, userId: string, version: number): Promise<Form> {
    const form = await this.findOne(id, userId);
    const versionRecord = await this.formVersionRepository.findOne({
      where: { formId: id, version },
    });

    if (!versionRecord) {
      throw new NotFoundException(`Version ${version} not found`);
    }

    form.schema = JSON.parse(JSON.stringify(versionRecord.schema));
    const rolled = await this.formsRepository.save(form);
    this.auditService.log(null, userId, 'form.rollback', 'form', id, { version }).catch(() => {});
    return rolled;
  }

  async duplicate(id: string, userId: string): Promise<Form> {
    const originalForm = await this.findOne(id, userId);

    const duplicatedForm = this.formsRepository.create({
      title: `${originalForm.title} (Copy)`,
      description: originalForm.description,
      userId,
      schema: originalForm.schema,
      settings: originalForm.settings,
      status: FormStatus.DRAFT,
    });

    return this.formsRepository.save(duplicatedForm);
  }

  async incrementViewCount(slug: string): Promise<void> {
    await this.formsRepository.increment({ slug }, 'viewCount', 1);
  }

  async incrementResponseCount(formId: string): Promise<Form> {
    const form = await this.formsRepository.findOne({ where: { id: formId } });
    if (!form) return null as unknown as Form;
    form.responseCount = (form.responseCount || 0) + 1;
    if (form.closeOnLimit && form.maxResponses != null && form.responseCount >= form.maxResponses) {
      form.status = FormStatus.CLOSED;
    }
    return this.formsRepository.save(form);
  }

  async setPassword(id: string, userId: string, password: string | null): Promise<Form> {
    const form = await this.findOne(id, userId);

    if (password) {
      // Hash the password
      const saltRounds = 10;
      form.passwordHash = await bcrypt.hash(password, saltRounds);
      form.isPasswordProtected = true;
    } else {
      // Remove password protection
      form.passwordHash = null;
      form.isPasswordProtected = false;
    }

    return this.formsRepository.save(form);
  }

  async verifyPassword(slug: string, password: string): Promise<boolean> {
    const form = await this.formsRepository.findOne({ where: { slug } });
    
    if (!form) {
      throw new NotFoundException('Form not found');
    }

    if (!form.isPasswordProtected || !form.passwordHash) {
      return true; // No password required
    }

    return bcrypt.compare(password, form.passwordHash);
  }

  async findBySlug(slug: string): Promise<Form | null> {
    const form = await this.formsRepository.findOne({ where: { slug } });
    if (form) {
      // Migrate legacy schema
      form.schema = migrateSchema(form.schema);
    }
    return form;
  }

  async archiveForm(id: string, userId: string): Promise<Form> {
    const form = await this.findOne(id, userId);
    form.status = FormStatus.ARCHIVED;
    return this.formsRepository.save(form);
  }

  async unarchiveForm(id: string, userId: string): Promise<Form> {
    const form = await this.findOne(id, userId);
    form.status = FormStatus.PUBLISHED;
    return this.formsRepository.save(form);
  }

  async getFormCount(userId: string, includeArchived: boolean = true): Promise<number> {
    const where: any = { userId };
    if (includeArchived) {
      where.status = In([FormStatus.DRAFT, FormStatus.PUBLISHED, FormStatus.ARCHIVED, FormStatus.CLOSED]);
    } else {
      where.status = In([FormStatus.DRAFT, FormStatus.PUBLISHED, FormStatus.CLOSED]);
    }
    return this.formsRepository.count({ where });
  }
}
