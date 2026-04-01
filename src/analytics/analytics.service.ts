import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between, MoreThanOrEqual, LessThanOrEqual } from 'typeorm';
import { Response } from '../responses/response.entity';
import { Form } from '../forms/form.entity';
import { flattenFields } from '../forms/schema/flattenFields';

export interface ResponseTrend {
  date: string;
  count: number;
}

export interface DeviceBreakdown {
  device: string;
  count: number;
  percentage: number;
}

export interface FieldBreakdownItem {
  value: string;
  count: number;
  percentage: number;
}

export interface FieldBreakdown {
  fieldId: string;
  label: string;
  type: string;
  total: number;
  breakdown: FieldBreakdownItem[];
}

export interface FormAnalytics {
  formId: string;
  formTitle: string;
  totalResponses: number;
  totalViews: number;
  conversionRate: number;
  avgCompletionTime: number | null;
  responseTrends: ResponseTrend[];
  deviceBreakdown: DeviceBreakdown[];
  fieldCompletionRates: Record<string, number>;
  dropOffPoints: { fieldId: string; fieldLabel: string; dropOffRate: number }[];
  fieldBreakdowns: FieldBreakdown[];
}

export interface OverviewAnalytics {
  totalForms: number;
  totalResponses: number;
  totalViews: number;
  avgConversionRate: number;
  responseTrends: ResponseTrend[];
  topForms: { formId: string; formTitle: string; responses: number }[];
  recentActivity: { date: string; responses: number }[];
}

@Injectable()
export class AnalyticsService {
  constructor(
    @InjectRepository(Response)
    private responsesRepository: Repository<Response>,
    @InjectRepository(Form)
    private formsRepository: Repository<Form>,
  ) {}

  async getOverviewAnalytics(userId: string, days: number = 30): Promise<OverviewAnalytics> {
    const forms = await this.formsRepository.find({ where: { userId } });
    const formIds = forms.map((f) => f.id);

    if (formIds.length === 0) {
      return {
        totalForms: 0,
        totalResponses: 0,
        totalViews: 0,
        avgConversionRate: 0,
        responseTrends: [],
        topForms: [],
        recentActivity: [],
      };
    }

    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    // Get total stats
    const totalForms = forms.length;
    const totalResponses = forms.reduce((sum, f) => sum + f.responseCount, 0);
    const totalViews = forms.reduce((sum, f) => sum + f.viewCount, 0);
    const avgConversionRate = totalViews > 0 ? (totalResponses / totalViews) * 100 : 0;

    // Get response trends
    const responseTrends = await this.getResponseTrends(formIds, days);

    // Get top forms
    const topForms = forms
      .sort((a, b) => b.responseCount - a.responseCount)
      .slice(0, 5)
      .map((f) => ({
        formId: f.id,
        formTitle: f.title,
        responses: f.responseCount,
      }));

    // Get recent activity (last 7 days)
    const recentActivityTrends = await this.getResponseTrends(formIds, 7);
    const recentActivity = recentActivityTrends.map(trend => ({
      date: trend.date,
      responses: trend.count,
    }));

    return {
      totalForms,
      totalResponses,
      totalViews,
      avgConversionRate: Math.round(avgConversionRate * 100) / 100,
      responseTrends,
      topForms,
      recentActivity,
    };
  }

  async getFormAnalytics(
    formId: string,
    userId: string,
    days: number = 30,
    startDate?: Date | null,
    endDate?: Date | null
  ): Promise<FormAnalytics> {
    const form = await this.formsRepository.findOne({
      where: { id: formId, userId },
    });

    if (!form) {
      throw new NotFoundException('Form not found');
    }

    // Use provided dates or calculate from days
    const start = startDate || (() => {
      const date = new Date();
      date.setDate(date.getDate() - days);
      return date;
    })();
    const end = endDate || new Date();

    // Get all responses for this form within date range
    const responses = await this.responsesRepository.find({
      where: {
        formId,
        createdAt: Between(start, end),
      },
      order: { createdAt: 'DESC' },
    });

    // Calculate conversion rate
    const conversionRate = form.viewCount > 0 
      ? (form.responseCount / form.viewCount) * 100 
      : 0;

    // Calculate average completion time
    const completionTimes = responses
      .filter((r) => r.metadata?.startedAt && r.metadata?.completedAt)
      .map((r) => {
        const start = new Date(r.metadata.startedAt).getTime();
        const end = new Date(r.metadata.completedAt).getTime();
        return (end - start) / 1000; // in seconds
      });
    
    const avgCompletionTime = completionTimes.length > 0
      ? completionTimes.reduce((a, b) => a + b, 0) / completionTimes.length
      : null;

    // Calculate days for trends
    const trendDays = days || Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));

    // Get response trends
    const responseTrends = await this.getResponseTrends([formId], trendDays, start);

    // Get device breakdown
    const deviceBreakdown = this.calculateDeviceBreakdown(responses);

    // Calculate field completion rates
    const allFields = flattenFields(form.schema);
    const fieldCompletionRates = this.calculateFieldCompletionRates(responses, allFields);

    // Calculate drop-off points
    const dropOffPoints = this.calculateDropOffPoints(responses, allFields);

    // Field breakdowns (yes_no, multiple_choice, dropdown, nps, legal)
    const fieldBreakdowns = this.calculateFieldBreakdowns(responses, allFields);

    return {
      formId: form.id,
      formTitle: form.title,
      totalResponses: form.responseCount,
      totalViews: form.viewCount,
      conversionRate: Math.round(conversionRate * 100) / 100,
      avgCompletionTime: avgCompletionTime ? Math.round(avgCompletionTime) : null,
      responseTrends,
      deviceBreakdown,
      fieldCompletionRates,
      dropOffPoints,
      fieldBreakdowns,
    };
  }

  private calculateFieldBreakdowns(
    responses: Response[],
    fields: any[],
  ): FieldBreakdown[] {
    const breakdownTypes = ['yes_no', 'multiple_choice', 'dropdown', 'nps', 'legal'];
    const result: FieldBreakdown[] = [];

    for (const field of fields) {
      if (!breakdownTypes.includes(field.type)) continue;

      const counts = new Map<string, number>();
      let total = 0;

      for (const r of responses) {
        const raw = r.answers?.[field.id];
        let value: string;
        if (raw === undefined || raw === null) {
          value = '(empty)';
        } else if (field.type === 'nps' && typeof raw === 'number') {
          value = String(raw);
        } else {
          value = String(raw);
        }
        counts.set(value, (counts.get(value) ?? 0) + 1);
        total++;
      }

      const breakdown: FieldBreakdownItem[] = Array.from(counts.entries())
        .map(([value, count]) => ({
          value,
          count,
          percentage: total > 0 ? Math.round((count / total) * 1000) / 10 : 0,
        }))
        .sort((a, b) => b.count - a.count);

      result.push({
        fieldId: field.id,
        label: field.label || `Question`,
        type: field.type,
        total,
        breakdown,
      });
    }

    return result;
  }

  private async getResponseTrends(
    formIds: string[],
    days: number,
    startDate?: Date
  ): Promise<ResponseTrend[]> {
    const start = startDate || (() => {
      const date = new Date();
      date.setDate(date.getDate() - days);
      return date;
    })();

    const responses = await this.responsesRepository.find({
      where: {
        formId: formIds.length === 1 ? formIds[0] : undefined,
        createdAt: MoreThanOrEqual(start),
      },
      select: ['createdAt'],
    });

    // Group by date
    const trendMap = new Map<string, number>();
    
    // Initialize all days
    for (let i = 0; i < days; i++) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      const dateStr = date.toISOString().split('T')[0];
      trendMap.set(dateStr, 0);
    }

    // Count responses per day
    responses.forEach((r) => {
      const dateStr = new Date(r.createdAt).toISOString().split('T')[0];
      if (trendMap.has(dateStr)) {
        trendMap.set(dateStr, (trendMap.get(dateStr) || 0) + 1);
      }
    });

    return Array.from(trendMap.entries())
      .map(([date, count]) => ({ date, count }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  private calculateDeviceBreakdown(responses: Response[]): DeviceBreakdown[] {
    const deviceCounts = new Map<string, number>();
    
    responses.forEach((r) => {
      const userAgent = r.metadata?.userAgent || '';
      let device = 'Unknown';
      
      if (/Mobile|Android|iPhone|iPad/i.test(userAgent)) {
        device = /iPad|Tablet/i.test(userAgent) ? 'Tablet' : 'Mobile';
      } else if (/Windows|Macintosh|Linux/i.test(userAgent)) {
        device = 'Desktop';
      }
      
      deviceCounts.set(device, (deviceCounts.get(device) || 0) + 1);
    });

    const total = responses.length;
    return Array.from(deviceCounts.entries()).map(([device, count]) => ({
      device,
      count,
      percentage: total > 0 ? Math.round((count / total) * 100) : 0,
    }));
  }

  private calculateFieldCompletionRates(
    responses: Response[],
    fields: any[]
  ): Record<string, number> {
    const rates: Record<string, number> = {};
    
    if (responses.length === 0) {
      fields.forEach((f) => {
        rates[f.id] = 0;
      });
      return rates;
    }

    fields.forEach((field) => {
      const completed = responses.filter(
        (r) => r.answers && r.answers[field.id] !== undefined && r.answers[field.id] !== ''
      ).length;
      rates[field.id] = Math.round((completed / responses.length) * 100);
    });

    return rates;
  }

  private calculateDropOffPoints(
    responses: Response[],
    fields: any[]
  ): { fieldId: string; fieldLabel: string; dropOffRate: number }[] {
    if (responses.length === 0 || fields.length === 0) {
      return [];
    }

    const dropOffs: { fieldId: string; fieldLabel: string; dropOffRate: number }[] = [];
    
    let previousCompleted = responses.length;
    
    fields.forEach((field, index) => {
      const completed = responses.filter(
        (r) => r.answers && r.answers[field.id] !== undefined && r.answers[field.id] !== ''
      ).length;
      
      const dropOffRate = previousCompleted > 0
        ? Math.round(((previousCompleted - completed) / previousCompleted) * 100)
        : 0;
      
      if (dropOffRate > 0) {
        dropOffs.push({
          fieldId: field.id,
          fieldLabel: field.label || `Question ${index + 1}`,
          dropOffRate,
        });
      }
      
      previousCompleted = completed;
    });

    return dropOffs.sort((a, b) => b.dropOffRate - a.dropOffRate).slice(0, 5);
  }
}

