
import { Module } from '@nestjs/common';

import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';
import { PaymentsRepository } from './payments.repository.js';

import { PrismaModule } from '../prisma/prisma.module.js';
import { BitesModule } from '../bites/bites.module.js';
import { UserActivityLogsModule } from '../logs/user-activity-logs/user-activity-logs.module.js';
import { EmailModule } from '../email/email.module.js';

@Module({
  imports: [
    PrismaModule,
    BitesModule,
    UserActivityLogsModule,
    EmailModule,
  ],
  controllers: [
    PaymentsController,
  ],
  providers: [
    PaymentsService,
    PaymentsRepository,
  ],
  exports: [
    PaymentsService,
  ],
})
export class PaymentsModule {}
