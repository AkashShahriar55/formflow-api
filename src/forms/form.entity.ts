import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  BeforeInsert,
} from 'typeorm';
import { nanoid } from 'nanoid';
import { User } from '../users/user.entity';
import { Response } from '../responses/response.entity';
import { FormVersion } from './form-version.entity';

export enum FormStatus {
  DRAFT = 'draft',
  PUBLISHED = 'published',
  CLOSED = 'closed',
  ARCHIVED = 'archived',
}

export interface FormSection {
  id: string;
  title: string;
  description?: string;
  hidden?: boolean;
  logic?: FieldLogic;
  fields: FormField[];
}

export interface FormSchema {
  sections: FormSection[];
  ending: FormEnding;
}

export type LogicCondition =
  | 'equals'
  | 'not_equals'
  | 'contains'
  | 'not_contains'
  | 'greater'
  | 'less'
  | 'is_empty'
  | 'is_not_empty';

export interface LogicRule {
  sourceFieldId: string;
  condition: LogicCondition;
  value: string;
  action: 'show' | 'hide' | 'jump';
  targetType?: 'field' | 'section';
  targetId?: string;
  targetFieldId?: string; // kept for backward compat
}

export interface FieldLogic {
  operator: 'and' | 'or';
  rules: LogicRule[];
}

export interface FormField {
  id: string;
  type: 'short_text' | 'long_text' | 'email' | 'multiple_choice' | 'dropdown' | 'rating' | 'number' | 'file_upload' | 'date' | 'phone' | 'yes_no' | 'statement' | 'url' | 'legal' | 'nps' | 'signature';
  label: string;
  description?: string;
  required: boolean;
  options?: string[];
  maxRating?: number;
  placeholder?: string;
  hidden?: boolean;
  defaultValue?: string;
  logic?: FieldLogic;
  acceptedFileTypes?: string;
  maxFileSize?: number;
  minValue?: number;
  maxValue?: number;
  minLength?: number;
  maxLength?: number;
  imageUrl?: string;
}

export interface FormEnding {
  type: 'message' | 'redirect';
  message?: string;
  redirectUrl?: string;
  buttonText?: string;
  buttonUrl?: string;
}

export type SpamProtectionType = 'honeypot' | 'recaptcha' | 'turnstile';

export interface SpamProtectionSettings {
  enabled: boolean;
  type: SpamProtectionType;
  siteKey?: string;
}

export interface TrackingSettings {
  metaPixelId?: string;
  googleAnalyticsId?: string;
  conversionEvents?: { onStart?: boolean; onComplete?: boolean };
}

export interface FormSettings {
  theme: {
    primaryColor: string;
    backgroundColor: string;
    textColor: string;
  };
  conversational: boolean;
  showProgressBar: boolean;
  spamProtection?: SpamProtectionSettings;
  tracking?: TrackingSettings;
}

@Entity('forms')
export class Form {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  userId: string;

  @Column({ nullable: true })
  workspaceId: string | null;

  @ManyToOne(() => User, (user) => user.forms, { onDelete: 'CASCADE' })
  user: User;

  @Column()
  title: string;

  @Column({ nullable: true })
  description: string;

  @Column({ unique: true })
  slug: string;

  @Column({
    type: 'jsonb',
    default: {
      sections: [{ id: 'sec_1', title: 'Section 1', fields: [] }],
      ending: { type: 'message', message: 'Thank you!' },
    },
  })
  schema: FormSchema;

  @Column({ default: 1 })
  version: number;

  @Column({ type: 'jsonb', nullable: true })
  publishedSchema: FormSchema | null;

  @Column({ type: 'timestamp', nullable: true })
  publishedAt: Date | null;

  @Column({
    type: 'jsonb',
    default: {
      theme: { primaryColor: '#6366f1', backgroundColor: '#ffffff', textColor: '#1f2937' },
      conversational: true,
      showProgressBar: true,
    },
  })
  settings: FormSettings;

  @Column({
    type: 'enum',
    enum: FormStatus,
    default: FormStatus.DRAFT,
  })
  status: FormStatus;

  @Column({ default: 0 })
  responseCount: number;

  @Column({ default: 0 })
  viewCount: number;

  @Column({ default: false })
  isPasswordProtected: boolean;

  @Column({ nullable: true })
  passwordHash: string;

  @Column({ type: 'timestamp', nullable: true })
  scheduledStart: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  scheduledEnd: Date | null;

  @Column({ type: 'int', nullable: true })
  maxResponses: number | null;

  @Column({ default: false })
  closeOnLimit: boolean;

  @OneToMany(() => Response, (response) => response.form)
  responses: Response[];

  @OneToMany(() => FormVersion, (fv) => fv.form)
  versions: FormVersion[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @BeforeInsert()
  generateSlug() {
    this.slug = nanoid(10);
  }
}
