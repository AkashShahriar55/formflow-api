import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  UseGuards,
  Request,
  ForbiddenException,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AiService } from './ai.service';
import { GenerateFormDto } from './dto/generate-form.dto';
import { PlanEnforcementService } from '../subscriptions/plan-enforcement.service';

@Controller('forms/:id/ai')
@UseGuards(JwtAuthGuard)
export class AiController {
  constructor(
    private aiService: AiService,
    private planEnforcementService: PlanEnforcementService,
  ) {}

  @Get('access')
  async checkAiAccess(@Request() req) {
    return this.planEnforcementService.canUseAI(req.user.id);
  }

  @Post('generate')
  async generate(
    @Request() req,
    @Param('id') id: string,
    @Body() generateFormDto: GenerateFormDto,
  ) {
    // Check AI access BEFORE calling AI service
    const canUseAI = await this.planEnforcementService.canUseAI(req.user.id);

    if (!canUseAI.allowed) {
      throw new ForbiddenException({
        message: 'AI features are not available on your current plan',
        statusCode: 403,
        error: 'AI_ACCESS_DENIED',
        upgrade: true,
        plan: req.user.plan,
        remainingGenerations: canUseAI.remainingGenerations,
      });
    }

    const result = await this.aiService.generateSchema(
      id,
      req.user.id,
      generateFormDto.prompt,
      generateFormDto.currentSchema,
      generateFormDto.history,
    );

    return result;
  }
}
