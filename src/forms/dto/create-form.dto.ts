import { IsString, IsOptional, MaxLength, MinLength } from 'class-validator';

export class CreateFormDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}
