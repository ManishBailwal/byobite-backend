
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

import { SystemLogsService } from './system-logs.service.js';
import { QuerySystemLogsDto } from './dto/query-system-logs.dto.js';

@Controller('admin/system-logs')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class SystemLogsController {
  constructor(
    private readonly systemLogsService: SystemLogsService,
  ) {}

  // -------------------- LIST SYSTEM LOGS --------------------

  @Get()
  findAll(@Query() query: QuerySystemLogsDto) {
    return this.systemLogsService.findAll({
      ...query,
      from: query.from ? new Date(query.from) : undefined,
      to: query.to ? new Date(query.to) : undefined,
    });
  }

  // -------------------- LOG STATISTICS --------------------

  @Get('statistics')
  getStatistics(@Query() query: QuerySystemLogsDto) {
    return this.systemLogsService.getStatistics({
      from: query.from ? new Date(query.from) : undefined,
      to: query.to ? new Date(query.to) : undefined,
    });
  }

  // -------------------- LATEST LOGS --------------------

  @Get('latest')
  findLatest(@Query('limit') limit?: string) {
    const parsedLimit = limit ? Number(limit) : 10;

    return this.systemLogsService.findLatest(
      Number.isFinite(parsedLimit) ? parsedLimit : 10,
    );
  }

  // -------------------- LOG DETAILS --------------------

  @Get(':id')
  async findById(@Param('id') id: string) {
    const log = await this.systemLogsService.findById(id);

    if (!log) {
      throw new NotFoundException('System log not found');
    }

    return log;
  }
}
