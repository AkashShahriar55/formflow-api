import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { Response } from './response.entity';
import { Form } from '../forms/form.entity';

@Injectable()
export class ResponsesService {
  constructor(
    @InjectRepository(Response)
    private responsesRepository: Repository<Response>,
    @InjectRepository(Form)
    private formsRepository: Repository<Form>,
  ) {}

  async findByFormId(formId: string, _userId?: string, from?: Date, to?: Date): Promise<Response[]> {
    const qb = this.responsesRepository.createQueryBuilder('r')
      .where('r.formId = :formId', { formId })
      .orderBy('r.createdAt', 'DESC');
    if (from) qb.andWhere('r.createdAt >= :from', { from });
    if (to) qb.andWhere('r.createdAt <= :to', { to });
    return qb.getMany();
  }

  async findOne(id: string, formId: string): Promise<Response> {
    const response = await this.responsesRepository.findOne({
      where: { id, formId },
    });

    if (!response) {
      throw new NotFoundException('Response not found');
    }

    return response;
  }

  async delete(id: string, formId: string): Promise<void> {
    const response = await this.findOne(id, formId);
    await this.responsesRepository.remove(response);
  }

  async exportCsv(formId: string, formSchema: any, from?: Date, to?: Date): Promise<string> {
    const list = await this.findByFormId(formId, undefined, from, to);
    // Support both old (fields[]) and new (sections[].fields[]) schema formats
    let fields: { id: string; label?: string }[] = [];
    if (formSchema?.sections && Array.isArray(formSchema.sections)) {
      fields = formSchema.sections.flatMap((s: any) => s.fields || []);
    } else if (formSchema?.fields && Array.isArray(formSchema.fields)) {
      fields = formSchema.fields;
    }
    const headers = ['Submitted At', ...fields.map((f) => (f.label || f.id).replace(/"/g, '""'))];
    const rows = list.map((r) => {
      const date = (r.submittedAt || r.createdAt)?.toISOString?.() || '';
      const cells = fields.map((f) => {
        const v = r.answers?.[f.id];
        const s = v == null ? '' : String(v);
        return `"${s.replace(/"/g, '""')}"`;
      });
      return [date, ...cells].join(',');
    });
    return [headers.map((h) => `"${h}"`).join(','), ...rows].join('\n');
  }

  async exportJson(formId: string, from?: Date, to?: Date): Promise<Record<string, unknown>[]> {
    const list = await this.findByFormId(formId, undefined, from, to);
    return list.map((r) => ({
      id: r.id,
      submittedAt: r.submittedAt,
      isComplete: r.isComplete,
      answers: r.answers,
      metadata: r.metadata,
    }));
  }

  async getRecentByUser(userId: string, limit: number = 10): Promise<any[]> {
    // Get all form IDs for user
    const forms = await this.formsRepository.find({
      where: { userId },
      select: ['id', 'title'],
    });
    const formIds = forms.map(f => f.id);

    if (formIds.length === 0) return [];

    // Get recent responses across all forms
    const responses = await this.responsesRepository.find({
      where: { formId: In(formIds) },
      order: { createdAt: 'DESC' },
      take: limit,
    });

    // Map responses to activity items with form titles
    return responses.map(response => {
      const form = forms.find(f => f.id === response.formId);
      return {
        id: response.id,
        formId: response.formId,
        formTitle: form?.title || 'Unknown Form',
        createdAt: response.createdAt,
        isComplete: response.isComplete,
      };
    });
  }
}
