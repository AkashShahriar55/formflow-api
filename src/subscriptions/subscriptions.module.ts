import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { Subscription } from './subscription.entity';
import { Invoice } from './invoice.entity';
import { SubscriptionsService } from './subscriptions.service';
import { SubscriptionsController } from './subscriptions.controller';
import { PlanEnforcementService } from './plan-enforcement.service';
import { User } from '../users/user.entity';
import { Form } from '../forms/form.entity';
import stripeConfig from '../config/stripe.config';

@Module({
  imports: [
    TypeOrmModule.forFeature([Subscription, Invoice, User, Form]),
    ConfigModule.forFeature(stripeConfig),
  ],
  controllers: [SubscriptionsController],
  providers: [SubscriptionsService, PlanEnforcementService],
  exports: [SubscriptionsService, PlanEnforcementService],
})
export class SubscriptionsModule {}

