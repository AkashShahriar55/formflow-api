import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { User } from '../users/user.entity';
import { Subscription } from '../subscriptions/subscription.entity';
import { Form } from '../forms/form.entity';

@Module({
  imports: [TypeOrmModule.forFeature([User, Subscription, Form])],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
