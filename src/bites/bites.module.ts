
import { Module } from '@nestjs/common';

import { BitesController } from './bites.controller.js';
import { BitesService } from './bites.service.js';
import { BitesRepository } from './bites.repository.js';

import { PrismaModule } from '../prisma/prisma.module.js';
import { EmailModule } from '../email/email.module.js';

@Module({
  imports: [
    PrismaModule,
    EmailModule,
  ],
  controllers: [BitesController],
  providers: [
    BitesService,
    BitesRepository,
  ],
  exports: [BitesService],
})
export class BitesModule {}
