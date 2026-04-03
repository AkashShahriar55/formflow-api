import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog } from './audit-log.entity';

@Injectable()
export class AuditService {
  constructor(
    @InjectRepository(AuditLog)
    private auditRepo: Repository<AuditLog>,
  ) {}

  async log(
    workspaceId: string | null,
    userId: string,
    action: string,
    resourceType: string,
    resourceId: string,
    metadata?: Record<string, unknown>,
  ): Promise<void> {
    await this.auditRepo.save(
      this.auditRepo.create({
        workspaceId,
        userId,
        action,
        resourceType,
        resourceId,
        metadata: metadata ?? null,
      }),
    );
  }

  async getLogs(workspaceId: string, take = 50): Promise<AuditLog[]> {
    return this.auditRepo.find({
      where: { workspaceId },
      order: { createdAt: 'DESC' },
      take,
    });
  }
}
