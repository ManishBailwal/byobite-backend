
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import {
  ThrottlerModule,
  ThrottlerGuard,
} from '@nestjs/throttler';
import { createObserveModule } from '@nestjs/observe';
import { ScheduleModule } from '@nestjs/schedule';

import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { HealthController } from './health/health.controller.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { AuthModule } from './auth/auth.module.js';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard.js';
import { AdminModule } from './admin/admin.module.js';
import { BitesModule } from './bites/bites.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { LogsModule } from './logs/logs.module.js';
import { RedisModule } from './redis/redis.module.js';


export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    ScheduleModule.forRoot(),
    ObserveModule.forRoot({
      appKey: process.env.OBSERVE_APP_KEY ?? 'YOUR_APP_KEY',
      appSecret: process.env.OBSERVE_APP_SECRET ?? 'YOUR_APP_SECRET',
      serviceId: 'byobite-backend',
    }),

    ThrottlerModule.forRoot([
      // General limit: 30 requests per minute per user or IP.
      {
        name: 'user-or-ip',
        ttl: 60_000,
        limit: 30,
        getTracker: async (req: Record<string, any>) =>
          req.user?.sub ??
          req.ip ??
          req.socket?.remoteAddress ??
          'unknown',
      },

      // Additional IP protection for authenticated requests.
      {
        name: 'ip-protection',
        ttl: 60_000,
        limit: 30,
        skipIf: (context) => {
          const req = context.switchToHttp().getRequest();
          return !req.user;
        },
        getTracker: async (req: Record<string, any>) =>
          req.ip ??
          req.socket?.remoteAddress ??
          'unknown',
      },

      // Strict authentication endpoint limit.
      {
        name: 'auth-ip',
        ttl: 60_000,
        limit: 5,
        skipIf: (context) => {
          const req = context.switchToHttp().getRequest();
          return !req.path?.startsWith('/auth/');
        },
        getTracker: async (req: Record<string, any>) =>
          req.ip ??

          req.socket?.remoteAddress ??
          'unknown',
      },
    ]),

    PrismaModule,
    AuthModule,
    AdminModule,
    BitesModule,
     PaymentsModule,
     LogsModule,
      RedisModule,

  ],

  controllers: [AppController, HealthController],

  providers: [
    AppService,

    // Verify JWT before applying rate limits.
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
