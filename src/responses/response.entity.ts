import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
} from 'typeorm';
import { Form } from '../forms/form.entity';

export interface ResponseMetadata {
  userAgent?: string;
  ipAddress?: string;
  startedAt: Date;
  completedAt?: Date;
}

@Entity('responses')
export class Response {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  formId: string;

  @ManyToOne(() => Form, (form) => form.responses, { onDelete: 'CASCADE' })
  form: Form;

  @Column({ type: 'jsonb', default: {} })
  answers: Record<string, any>;

  @Column({ type: 'jsonb', default: {} })
  metadata: ResponseMetadata;

  @Column({ default: false })
  isComplete: boolean;

  @Column({ nullable: true })
  submittedAt: Date;

  @CreateDateColumn()
  createdAt: Date;
}
