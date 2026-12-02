
import { Module } from '@nestjs/common';

import { UserActivityLogsController } from './user-activity-logs.controller.js';
import { UserActivityLogsRepository } from './user-activity-logs.repository.js';
import { UserActivityLogsService } from './user-activity-logs.service.js';

@Module({
  controllers: [UserActivityLogsController],
  providers: [
    UserActivityLogsRepository,
    UserActivityLogsService,
  ],
  exports: [
    UserActivityLogsService,
    UserActivityLogsRepository,
  ],
})
export class UserActivityLogsModule {}
