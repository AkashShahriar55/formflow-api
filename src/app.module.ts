import { Module, NestModule, MiddlewareConsumer } from '@nestjs/common';
import { RequestLoggerMiddleware } from './common/middleware/request-logger.middleware';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { FormsModule } from './forms/forms.module';
import { ResponsesModule } from './responses/responses.module';
import { PublicModule } from './public/public.module';
import { SubscriptionsModule } from './subscriptions/subscriptions.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { WebhooksModule } from './webhooks/webhooks.module';
import { WorkspacesModule } from './workspaces/workspaces.module';
import { AuditModule } from './audit/audit.module';
import { AiModule } from './ai/ai.module';
import { AdminModule } from './admin/admin.module';
import { EmailModule } from './email/email.module';
import stripeConfig from './config/stripe.config';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [stripeConfig],
    }),
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 60 }]),
    TypeOrmModule.forRoot({
      type: 'postgres',
      url: process.env.DATABASE_URL,
      ssl: process.env.DATABASE_URL?.includes('neon.tech')
        ? { rejectUnauthorized: false }
        : false,
      entities: [__dirname + '/**/*.entity{.ts,.js}'],
      // synchronize is ONLY enabled when explicitly opted-in during local dev
      // Never rely on this in production — use migrations instead
      synchronize: process.env.NODE_ENV === 'development' && process.env.ALLOW_SCHEMA_SYNC === 'true',
      migrations: [__dirname + '/migrations/**/*{.ts,.js}'],
      migrationsRun: process.env.RUN_MIGRATIONS === 'true',
      logging: process.env.NODE_ENV === 'development',
    }),
    AuthModule,
    UsersModule,
    FormsModule,
    ResponsesModule,
    PublicModule,
    SubscriptionsModule,
    AnalyticsModule,
    WebhooksModule,
    WorkspacesModule,
    AuditModule,
    AiModule,
    AdminModule,
    EmailModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestLoggerMiddleware).forRoutes('*');
  }
}
