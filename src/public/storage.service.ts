import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Readable } from 'stream';
import * as fs from 'fs';
import * as path from 'path';
import { nanoid } from 'nanoid';

export interface UploadResult {
  url: string;
  filename: string;
  originalName: string;
  size: number;
  mimeType: string;
  provider: string;
}

@Injectable()
export class StorageService implements OnModuleInit {
  private readonly logger = new Logger(StorageService.name);
  private gcpStorage: any = null;
  private provider: string;
  private localPath: string;
  private localBaseUrl: string;
  private gcpBucket: string;
  private gcpProjectId: string;
  private gcpKeyFilename: string;
  private cloudinaryCloudName: string;
  private cloudinaryApiKey: string;
  private cloudinaryApiSecret: string;
  private maxFileSize: number;
  private allowedMimeTypes: string[];

  constructor(private configService: ConfigService) {
    // Load config from environment directly
    this.provider = this.configService.get<string>('STORAGE_PROVIDER') || 'local';
    this.localPath = this.configService.get<string>('STORAGE_LOCAL_PATH') || './uploads';
    this.localBaseUrl = this.configService.get<string>('STORAGE_LOCAL_BASE_URL') || 'http://localhost:3000/api/public/files';
    this.gcpBucket = this.configService.get<string>('GCP_STORAGE_BUCKET') || '';
    this.gcpProjectId = this.configService.get<string>('GCP_PROJECT_ID') || '';
    this.gcpKeyFilename = this.configService.get<string>('GCP_KEY_FILENAME') || '';
    this.cloudinaryCloudName = this.configService.get<string>('CLOUDINARY_CLOUD_NAME') || '';
    this.cloudinaryApiKey = this.configService.get<string>('CLOUDINARY_API_KEY') || '';
    this.cloudinaryApiSecret = this.configService.get<string>('CLOUDINARY_API_SECRET') || '';
    this.maxFileSize = parseInt(this.configService.get<string>('MAX_FILE_SIZE_MB') || '50', 10);
    
    const mimeTypes = this.configService.get<string>('ALLOWED_MIME_TYPES');
    this.allowedMimeTypes = mimeTypes ? mimeTypes.split(',') : [];
  }

  async onModuleInit() {
    this.logger.log(`Initializing storage provider: ${this.provider}`);
    
    // Initialize storage provider based on config
    if (this.provider === 'gcp' && this.gcpBucket) {
      try {
        // Dynamic import for GCP - only if package is installed
        const gcs = require('@google-cloud/storage');
        this.gcpStorage = new gcs.Storage({
          projectId: this.gcpProjectId,
          keyFilename: this.gcpKeyFilename || undefined,
        });
        this.logger.log('GCP Storage initialized');
      } catch (error) {
        this.logger.warn('GCP Storage package not installed, falling back to local storage');
        this.provider = 'local';
      }
    } else if (this.provider === 'cloudinary' && this.cloudinaryCloudName && this.cloudinaryApiKey) {
      try {
        const cloudinary = require('cloudinary').v2;
        cloudinary.config({
          cloud_name: this.cloudinaryCloudName,
          api_key: this.cloudinaryApiKey,
          api_secret: this.cloudinaryApiSecret,
        });
        this.logger.log('Cloudinary initialized');
      } catch (error) {
        this.logger.warn('Cloudinary package not configured properly, falling back to local storage');
        this.provider = 'local';
      }
    }
    
    // Always ensure local upload directory exists (as fallback)
    const uploadDir = path.resolve(this.localPath);
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
      this.logger.log(`Created upload directory: ${uploadDir}`);
    }
    
    this.logger.log(`Storage provider ready: ${this.provider}`);
  }
  
  getLocalPath(): string {
    return path.resolve(this.localPath);
  }

  async uploadFile(file: Express.Multer.File): Promise<UploadResult> {
    this.logger.log(`Uploading file using provider: ${this.provider}`);

    switch (this.provider) {
      case 'gcp':
        return this.uploadToGCP(file);
      case 'cloudinary':
        return this.uploadToCloudinary(file);
      case 'local':
      default:
        return this.uploadToLocal(file);
    }
  }

  private async uploadToLocal(file: Express.Multer.File): Promise<UploadResult> {
    const uploadDir = path.resolve(this.localPath);
    
    // Ensure directory exists
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    
    // Generate unique filename
    const ext = path.extname(file.originalname);
    const uniqueName = `${nanoid(16)}${ext}`;
    const filePath = path.join(uploadDir, uniqueName);

    // Write file to disk
    await fs.promises.writeFile(filePath, file.buffer);

    // Generate URL
    const url = `${this.localBaseUrl}/${uniqueName}`;

    this.logger.log(`File uploaded locally: ${uniqueName}`);

    return {
      url,
      filename: uniqueName,
      originalName: file.originalname,
      size: file.size,
      mimeType: file.mimetype,
      provider: 'local',
    };
  }

  private async uploadToGCP(file: Express.Multer.File): Promise<UploadResult> {
    if (!this.gcpStorage) {
      this.logger.warn('GCP Storage not initialized, falling back to local');
      return this.uploadToLocal(file);
    }

    const bucket = this.gcpStorage.bucket(this.gcpBucket);
    
    // Generate unique filename
    const ext = path.extname(file.originalname);
    const uniqueName = `formflow-uploads/${nanoid(16)}${ext}`;
    
    const blob = bucket.file(uniqueName);
    const blobStream = blob.createWriteStream({
      resumable: false,
      metadata: {
        contentType: file.mimetype,
      },
    });

    return new Promise((resolve, reject) => {
      blobStream.on('error', (err) => {
        reject(new Error(`GCP upload failed: ${err.message}`));
      });

      blobStream.on('finish', async () => {
        // Make the file publicly accessible
        await blob.makePublic();
        
        const url = `https://storage.googleapis.com/${this.gcpBucket}/${uniqueName}`;
        
        resolve({
          url,
          filename: uniqueName,
          originalName: file.originalname,
          size: file.size,
          mimeType: file.mimetype,
          provider: 'gcp',
        });
      });

      blobStream.end(file.buffer);
    });
  }

  private async uploadToCloudinary(file: Express.Multer.File): Promise<UploadResult> {
    if (!this.cloudinaryCloudName || !this.cloudinaryApiKey) {
      this.logger.warn('Cloudinary not configured, falling back to local');
      return this.uploadToLocal(file);
    }

    try {
      const cloudinary = require('cloudinary').v2;
      
      return new Promise((resolve, reject) => {
        const uploadStream = cloudinary.uploader.upload_stream(
          {
            folder: 'formflow-uploads',
            resource_type: 'auto',
          },
          (error: any, result: any) => {
            if (error) {
              reject(new Error(`Cloudinary upload failed: ${error.message}`));
              return;
            }
            
            if (!result) {
              reject(new Error('Cloudinary upload failed: No result returned'));
              return;
            }

            resolve({
              url: result.secure_url,
              filename: result.public_id,
              originalName: file.originalname,
              size: file.size,
              mimeType: file.mimetype,
              provider: 'cloudinary',
            });
          },
        );

        const stream = Readable.from(file.buffer);
        stream.pipe(uploadStream);
      });
    } catch (error) {
      this.logger.warn('Cloudinary upload failed, falling back to local');
      return this.uploadToLocal(file);
    }
  }

  async deleteFile(filename: string, targetProvider?: string): Promise<void> {
    const providerToUse = targetProvider || this.provider;

    switch (providerToUse) {
      case 'gcp':
        await this.deleteFromGCP(filename);
        break;
      case 'cloudinary':
        await this.deleteFromCloudinary(filename);
        break;
      case 'local':
      default:
        await this.deleteFromLocal(filename);
        break;
    }
  }

  private async deleteFromLocal(filename: string): Promise<void> {
    const filePath = path.join(path.resolve(this.localPath), filename);
    if (fs.existsSync(filePath)) {
      await fs.promises.unlink(filePath);
    }
  }

  private async deleteFromGCP(filename: string): Promise<void> {
    if (!this.gcpStorage) {
      throw new Error('GCP Storage not initialized');
    }
    
    const bucket = this.gcpStorage.bucket(this.gcpBucket);
    await bucket.file(filename).delete();
  }

  private async deleteFromCloudinary(publicId: string): Promise<void> {
    try {
      const cloudinary = require('cloudinary').v2;
      await cloudinary.uploader.destroy(publicId);
    } catch (error) {
      this.logger.error('Failed to delete from Cloudinary:', error);
    }
  }

  getConfig() {
    return {
      provider: this.provider,
      maxFileSize: this.maxFileSize,
      allowedMimeTypes: this.allowedMimeTypes,
    };
  }
}

