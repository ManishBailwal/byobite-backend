
import { Injectable, Logger } from '@nestjs/common';
import { Cron, } from '@nestjs/schedule';

import { BitesService } from './bites.service.js';

@Injectable()
export class BiteExpirationScheduler {
  private readonly logger = new Logger(BiteExpirationScheduler.name);

  constructor(
    private readonly bitesService: BitesService,
  ) {}

  @Cron('*/2 * * * *')
  async handleBiteExpiration() {
    try {
      await this.bitesService.expireBites();
    } catch (error) {
      this.logger.error(
        'Bite expiration scheduler failed',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
