
import {
  Controller,
  Get,
  Param,
  Query,
  UseGuards,
  NotFoundException,
} from '@nestjs/common';

import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../auth/guards/roles.guard.js';
import { Roles } from '../../auth/decorators/roles.decorator.js';

import { UserActivityLogsService } from './user-activity-logs.service.js';
import { QueryUserActivityLogsDto } from './dto/query-user-activity-logs.dto.js';

@Controller('admin/user-activity-logs')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class UserActivityLogsController {
  constructor(
    private readonly userActivityLogsService: UserActivityLogsService,
  ) {}

  // -------------------- LIST ACTIVITY LOGS --------------------

  @Get()
  findAll(@Query() query: QueryUserActivityLogsDto) {
    return this.userActivityLogsService.findAll({
      ...query,
      from: query.from ? new Date(query.from) : undefined,
      to: query.to ? new Date(query.to) : undefined,
    });
  }

  // -------------------- ACTIVITY STATISTICS --------------------

  @Get('statistics')
  getStatistics(@Query() query: QueryUserActivityLogsDto) {
    return this.userActivityLogsService.getStatistics({
      from: query.from ? new Date(query.from) : undefined,
      to: query.to ? new Date(query.to) : undefined,
    });
  }

  // -------------------- LATEST ACTIVITIES --------------------

  @Get('latest')
  findLatest(@Query('limit') limit?: string) {
    const parsedLimit = limit ? Number(limit) : 10;

    return this.userActivityLogsService.findLatest(
      Number.isFinite(parsedLimit) ? parsedLimit : 10,
    );
  }

  // -------------------- ACTIVITY DETAILS --------------------

  @Get(':id')
  async findById(@Param('id') id: string) {
    const log = await this.userActivityLogsService.findById(id);

    if (!log) {
      throw new NotFoundException('User activity log not found');
    }

    return log;
  }
}
