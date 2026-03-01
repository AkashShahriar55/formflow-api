import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Req,
  Res,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { FileInterceptor } from '@nestjs/platform-express';
import { Request, Response } from 'express';
import * as fs from 'fs';
import * as path from 'path';
import { PublicService } from './public.service';
import { StorageService } from './storage.service';
import { SubmitResponseDto } from './dto/submit-response.dto';

@Controller('public')
export class PublicController {
  constructor(
    private publicService: PublicService,
    private storageService: StorageService,
  ) {}

  @Get('forms/:slug')
  async getForm(@Param('slug') slug: string) {
    return this.publicService.getFormBySlug(slug);
  }

  @Post('forms/:slug/verify-password')
  async verifyPassword(
    @Param('slug') slug: string,
    @Body() body: { password: string },
  ) {
    const isValid = await this.publicService.verifyFormPassword(slug, body.password);
    return { valid: isValid };
  }

  @Get('forms/:slug/is-protected')
  async isPasswordProtected(@Param('slug') slug: string) {
    const isProtected = await this.publicService.isFormPasswordProtected(slug);
    return { isPasswordProtected: isProtected };
  }

  @Post('forms/:slug/start')
  async startResponse(@Param('slug') slug: string, @Req() req: Request) {
    const ipAddress = req.ip || req.socket?.remoteAddress;
    return this.publicService.startResponse(slug, ipAddress);
  }

  @Patch('forms/:slug/responses/:responseId')
  async updatePartialResponse(
    @Param('slug') slug: string,
    @Param('responseId') responseId: string,
    @Body() body: { answers: Record<string, unknown> },
  ) {
    return this.publicService.updatePartialResponse(slug, responseId, body.answers || {});
  }

  @Post('forms/:slug/submit')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  async submitResponse(
    @Param('slug') slug: string,
    @Body() submitResponseDto: SubmitResponseDto,
    @Req() req: Request,
  ) {
    const ipAddress = req.ip || req.socket.remoteAddress;
    return this.publicService.submitResponse(slug, submitResponseDto, ipAddress);
  }

  @Post('upload')
  @UseInterceptors(FileInterceptor('file'))
  async uploadFile(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('No file provided');
    }

    const config = this.storageService.getConfig();

    // Validate file size
    const maxSize = config.maxFileSize * 1024 * 1024; // Convert MB to bytes
    if (file.size > maxSize) {
      throw new BadRequestException(`File size exceeds ${config.maxFileSize}MB limit`);
    }

    // Validate file type (if restrictions are set)
    if (config.allowedMimeTypes.length > 0 && !config.allowedMimeTypes.includes(file.mimetype)) {
      throw new BadRequestException(`File type ${file.mimetype} is not allowed`);
    }

    try {
      const result = await this.storageService.uploadFile(file);

      return {
        url: result.url,
        filename: result.filename,
        originalName: result.originalName,
        size: result.size,
        mimeType: result.mimeType,
        provider: result.provider,
      };
    } catch (error) {
      throw new BadRequestException('File upload failed: ' + error.message);
    }
  }

  @Get('storage/config')
  getStorageConfig() {
    const config = this.storageService.getConfig();
    return {
      maxFileSize: config.maxFileSize,
      allowedMimeTypes: config.allowedMimeTypes,
    };
  }

  @Get('files/:filename')
  async getFile(@Param('filename') filename: string, @Res() res: Response) {
    // Security: prevent directory traversal
    const sanitizedFilename = path.basename(filename);
    const filePath = path.join(this.storageService.getLocalPath(), sanitizedFilename);

    if (!fs.existsSync(filePath)) {
      throw new NotFoundException('File not found');
    }

    // Get file extension for content type
    const ext = path.extname(sanitizedFilename).toLowerCase();
    const mimeTypes: Record<string, string> = {
      '.pdf': 'application/pdf',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.gif': 'image/gif',
      '.webp': 'image/webp',
      '.doc': 'application/msword',
      '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      '.xls': 'application/vnd.ms-excel',
      '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      '.txt': 'text/plain',
      '.csv': 'text/csv',
    };

    const contentType = mimeTypes[ext] || 'application/octet-stream';
    res.setHeader('Content-Type', contentType);
    
    const fileStream = fs.createReadStream(filePath);
    fileStream.pipe(res);
  }
}
