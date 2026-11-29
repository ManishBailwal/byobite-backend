
import { Module } from '@nestjs/common';

import { BitesController } from './bites.controller.js';
import { BitesService } from './bites.service.js';
import { BitesRepository } from './bites.repository.js';
import { BiteExpirationScheduler } from './bite-expiration.scheduler.js';

import { PrismaModule } from '../prisma/prisma.module.js';
import { EmailModule } from '../email/email.module.js';
import { UserActivityLogsModule } from '../logs/user-activity-logs/user-activity-logs.module.js';

@Module({
  imports: [
    PrismaModule,
    EmailModule,
    UserActivityLogsModule,
  ],
  controllers: [BitesController],
  providers: [
    BitesService,
    BitesRepository,
    BiteExpirationScheduler,
  ],
  exports: [BitesService],
})
export class BitesModule {}
