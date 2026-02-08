import {
  Controller,
  Get,
  Delete,
  Param,
  Query,
  UseGuards,
  Request,
  Res,
  Header,
} from '@nestjs/common';
import { Response } from 'express';
import { ResponsesService } from './responses.service';
import { FormsService } from '../forms/forms.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('forms/:formId/responses')
@UseGuards(JwtAuthGuard)
export class ResponsesController {
  constructor(
    private responsesService: ResponsesService,
    private formsService: FormsService,
  ) {}

  @Get()
  async findAll(
    @Request() req,
    @Param('formId') formId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    await this.formsService.findOne(formId, req.user.id);
    const fromDate = from ? new Date(from) : undefined;
    const toDate = to ? new Date(to) : undefined;
    return this.responsesService.findByFormId(formId, req.user.id, fromDate, toDate);
  }

  @Get('export')
  async exportResponses(
    @Request() req,
    @Param('formId') formId: string,
    @Res() res: Response,
    @Query('format') format: 'csv' | 'json' = 'csv',
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const form = await this.formsService.findOne(formId, req.user.id);
    const fromDate = from ? new Date(from) : undefined;
    const toDate = to ? new Date(to) : undefined;
    if (format === 'json') {
      const data = await this.responsesService.exportJson(form.id, fromDate, toDate);
      res.setHeader('Content-Type', 'application/json');
      res.send(JSON.stringify(data, null, 2));
      return;
    }
    const csv = await this.responsesService.exportCsv(form.id, form.schema, fromDate, toDate);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="responses-${formId}.csv"`);
    res.send(csv);
  }

  @Get(':id')
  async findOne(
    @Request() req,
    @Param('formId') formId: string,
    @Param('id') id: string,
  ) {
    // Verify form belongs to user
    await this.formsService.findOne(formId, req.user.id);
    return this.responsesService.findOne(id, formId);
  }

  @Delete(':id')
  async delete(
    @Request() req,
    @Param('formId') formId: string,
    @Param('id') id: string,
  ) {
    // Verify form belongs to user
    await this.formsService.findOne(formId, req.user.id);
    await this.responsesService.delete(id, formId);
    return { message: 'Response deleted successfully' };
  }
}
