import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { Form } from '../forms/form.entity';
import { Response } from '../responses/response.entity';
import { PublicService } from './public.service';
import { PublicController } from './public.controller';
import { StorageService } from './storage.service';
import { FormsModule } from '../forms/forms.module';
import { WebhooksModule } from '../webhooks/webhooks.module';
import { UsersModule } from '../users/users.module';
import { EmailModule } from '../email/email.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Form, Response]),
    FormsModule,
    WebhooksModule,
    UsersModule,
    EmailModule,
    ConfigModule,
  ],
  providers: [PublicService, StorageService],
  controllers: [PublicController],
  exports: [StorageService],
})
export class PublicModule {}
