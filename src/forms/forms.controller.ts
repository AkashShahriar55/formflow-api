import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Body,
  Param,
  UseGuards,
  Request,
} from '@nestjs/common';
import { FormsService } from './forms.service';
import { CreateFormDto } from './dto/create-form.dto';
import { UpdateFormDto } from './dto/update-form.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('forms')
@UseGuards(JwtAuthGuard)
export class FormsController {
  constructor(private formsService: FormsService) {}

  @Post()
  async create(@Request() req, @Body() createFormDto: CreateFormDto) {
    return this.formsService.create(req.user.id, createFormDto);
  }

  @Get()
  async findAll(@Request() req) {
    return this.formsService.findAll(req.user.id);
  }

  @Get(':id')
  async findOne(@Request() req, @Param('id') id: string) {
    return this.formsService.findOne(id, req.user.id);
  }

  @Put(':id')
  async update(
    @Request() req,
    @Param('id') id: string,
    @Body() updateFormDto: UpdateFormDto,
  ) {
    return this.formsService.update(id, req.user.id, updateFormDto);
  }

  @Delete(':id')
  async delete(@Request() req, @Param('id') id: string) {
    await this.formsService.delete(id, req.user.id);
    return { message: 'Form deleted successfully' };
  }

  @Post(':id/publish')
  async publish(@Request() req, @Param('id') id: string) {
    return this.formsService.publish(id, req.user.id);
  }

  @Post(':id/duplicate')
  async duplicate(@Request() req, @Param('id') id: string) {
    return this.formsService.duplicate(id, req.user.id);
  }

  @Post(':id/password')
  async setPassword(
    @Request() req,
    @Param('id') id: string,
    @Body() body: { password: string | null },
  ) {
    return this.formsService.setPassword(id, req.user.id, body.password);
  }

  @Get(':id/versions')
  async getVersionHistory(@Request() req, @Param('id') id: string) {
    return this.formsService.getVersionHistory(id, req.user.id);
  }

  @Post(':id/rollback/:version')
  async rollback(
    @Request() req,
    @Param('id') id: string,
    @Param('version') version: string,
  ) {
    return this.formsService.rollback(id, req.user.id, parseInt(version, 10));
  }

  @Patch(':id/archive')
  async archiveForm(@Request() req, @Param('id') id: string) {
    return this.formsService.archiveForm(id, req.user.id);
  }

  @Patch(':id/unarchive')
  async unarchiveForm(@Request() req, @Param('id') id: string) {
    return this.formsService.unarchiveForm(id, req.user.id);
  }
}
