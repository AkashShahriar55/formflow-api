import { Controller, Get, Post, Body, Param, UseGuards, Request } from '@nestjs/common';
import { WorkspacesService } from './workspaces.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('workspaces')
@UseGuards(JwtAuthGuard)
export class WorkspacesController {
  constructor(private workspacesService: WorkspacesService) {}

  @Post()
  async create(@Request() req, @Body() body: { name: string }) {
    return this.workspacesService.create(req.user.id, body.name || 'My Workspace');
  }

  @Get()
  async findAll(@Request() req) {
    return this.workspacesService.findForUser(req.user.id);
  }

  @Get(':id')
  async findOne(@Request() req, @Param('id') id: string) {
    return this.workspacesService.findOne(id, req.user.id);
  }

  @Get(':id/members')
  async getMembers(@Request() req, @Param('id') id: string) {
    return this.workspacesService.getMembers(id, req.user.id);
  }
}
