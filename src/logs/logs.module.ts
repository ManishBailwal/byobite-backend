
import { Module } from '@nestjs/common';

import { SystemLogsModule } from './system-logs/system-logs.module.js';
import { UserActivityLogsModule } from './user-activity-logs/user-activity-logs.module.js';

@Module({
  imports: [
    SystemLogsModule,
    UserActivityLogsModule,
  ],
  exports: [
    SystemLogsModule,
    UserActivityLogsModule,
  ],
})
export class LogsModule {}
