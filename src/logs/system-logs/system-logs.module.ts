import { Module } from '@nestjs/common';

import { SystemLogsRepository } from './system-logs.repository.js';
import { SystemLogsService } from './system-logs.service.js';
import { SystemLogsController } from './system-logs.controller.js';

@Module({
     controllers: [SystemLogsController],
  providers: [SystemLogsRepository, SystemLogsService],
  exports: [SystemLogsService, SystemLogsRepository],
})
export class SystemLogsModule {}