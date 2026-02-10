import {
  Controller,
  Get,
  Query,
  UseGuards,
  Request,
} from '@nestjs/common';
import { ResponsesService } from './responses.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('responses')
@UseGuards(JwtAuthGuard)
export class ResponsesGlobalController {
  constructor(private responsesService: ResponsesService) {}

  @Get('recent')
  async getRecentResponses(
    @Request() req,
    @Query('limit') limit?: string,
  ): Promise<any[]> {
    const limitNum = limit ? parseInt(limit, 10) : 10;
    return this.responsesService.getRecentByUser(req.user.id, limitNum);
  }
}
