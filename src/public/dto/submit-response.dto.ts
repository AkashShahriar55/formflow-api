import { IsObject, IsOptional, IsString } from 'class-validator';

export class SubmitResponseDto {
  @IsObject()
  answers: Record<string, any>;

  @IsOptional()
  @IsObject()
  metadata?: {
    userAgent?: string;
  };

  /** Honeypot: if this field is non-empty, reject as spam */
  @IsOptional()
  @IsString()
  _honeypot?: string;

  /** reCAPTCHA v2/v3 or Turnstile token for server verification */
  @IsOptional()
  @IsString()
  _captchaToken?: string;

  /** For partial submission recovery: existing response id to update */
  @IsOptional()
  @IsString()
  responseId?: string;
}
