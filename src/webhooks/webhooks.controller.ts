import { Controller, Get, Post, Put, Delete, Body, Param, UseGuards, Request } from '@nestjs/common';
import { WebhooksService } from './webhooks.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('forms/:formId/webhooks')
@UseGuards(JwtAuthGuard)
export class WebhooksController {
  constructor(private webhooksService: WebhooksService) {}

  @Post()
  async create(
    @Request() req,
    @Param('formId') formId: string,
    @Body() body: { url: string; events?: string[] },
  ) {
    return this.webhooksService.create(formId, req.user.id, body.url, body.events || ['submission.created']);
  }

  @Get()
  async findAll(@Request() req, @Param('formId') formId: string) {
    return this.webhooksService.findAll(formId, req.user.id);
  }

  @Get(':id')
  async findOne(@Request() req, @Param('formId') formId: string, @Param('id') id: string) {
    return this.webhooksService.findOne(id, formId, req.user.id);
  }

  @Put(':id')
  async update(
    @Request() req,
    @Param('formId') formId: string,
    @Param('id') id: string,
    @Body() body: { url?: string; events?: string[]; isActive?: boolean },
  ) {
    return this.webhooksService.update(id, formId, req.user.id, body);
  }

  @Delete(':id')
  async delete(@Request() req, @Param('formId') formId: string, @Param('id') id: string) {
    await this.webhooksService.delete(id, formId, req.user.id);
    return { message: 'Webhook deleted' };
  }

  @Post(':id/test')
  async test(@Request() req, @Param('formId') formId: string, @Param('id') id: string) {
    return this.webhooksService.triggerTest(id, formId, req.user.id);
  }

  @Get(':id/logs')
  async getLogs(
    @Request() req,
    @Param('formId') formId: string,
    @Param('id') id: string,
  ) {
    return this.webhooksService.getLogs(id, formId, req.user.id);
  }
}
