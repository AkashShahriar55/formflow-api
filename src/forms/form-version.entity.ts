import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Form, FormSchema } from './form.entity';

@Entity('form_versions')
export class FormVersion {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  formId: string;

  @ManyToOne(() => Form, { onDelete: 'CASCADE' })
  @JoinColumn()
  form: Form;

  @Column()
  version: number;

  @Column({ type: 'jsonb' })
  schema: FormSchema;

  @CreateDateColumn()
  publishedAt: Date;
}
