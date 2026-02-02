import { IsString, IsOptional, IsObject, IsInt, IsBoolean, IsDateString, MaxLength, Min } from 'class-validator';
import { FormSchema, FormSettings } from '../form.entity';

export class UpdateFormDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsObject()
  schema?: FormSchema;

  @IsOptional()
  @IsObject()
  settings?: FormSettings;

  @IsOptional()
  @IsDateString()
  scheduledStart?: string | null;

  @IsOptional()
  @IsDateString()
  scheduledEnd?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxResponses?: number | null;

  @IsOptional()
  @IsBoolean()
  closeOnLimit?: boolean;
}
