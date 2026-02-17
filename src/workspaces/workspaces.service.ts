import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { nanoid } from 'nanoid';
import { Workspace } from './workspace.entity';
import { WorkspaceMember, WorkspaceRole } from './workspace-member.entity';

@Injectable()
export class WorkspacesService {
  constructor(
    @InjectRepository(Workspace)
    private workspaceRepo: Repository<Workspace>,
    @InjectRepository(WorkspaceMember)
    private memberRepo: Repository<WorkspaceMember>,
  ) {}

  async create(userId: string, name: string): Promise<Workspace> {
    const slug = nanoid(10);
    const ws = await this.workspaceRepo.save(
      this.workspaceRepo.create({ name, slug, ownerId: userId }),
    );
    await this.memberRepo.save(
      this.memberRepo.create({
        workspaceId: ws.id,
        userId,
        role: 'owner',
        invitedBy: userId,
      }),
    );
    return ws;
  }

  async findForUser(userId: string): Promise<Workspace[]> {
    const members = await this.memberRepo.find({
      where: { userId },
      relations: ['workspace'],
    });
    return members.map((m) => m.workspace);
  }

  async findOne(id: string, userId: string): Promise<Workspace> {
    const member = await this.memberRepo.findOne({
      where: { workspaceId: id, userId },
      relations: ['workspace'],
    });
    if (!member) throw new NotFoundException('Workspace not found');
    return member.workspace;
  }

  async getMembers(workspaceId: string, userId: string): Promise<WorkspaceMember[]> {
    await this.findOne(workspaceId, userId);
    return this.memberRepo.find({
      where: { workspaceId },
      relations: ['user'],
      order: { joinedAt: 'ASC' },
    });
  }

  async getRole(workspaceId: string, userId: string): Promise<WorkspaceRole | null> {
    const m = await this.memberRepo.findOne({
      where: { workspaceId, userId },
    });
    return m?.role ?? null;
  }
}
