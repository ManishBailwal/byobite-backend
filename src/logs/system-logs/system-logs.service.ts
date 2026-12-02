
import { Injectable, Logger } from '@nestjs/common';
import {
  SystemLogLevel,
  type Prisma,
  type UserRole,
} from '../../generated/prisma/client.js';

import {
  SystemLogsRepository,
  type SystemLogFilters,
} from './system-logs.repository.js';

export interface CreateSystemLogInput {
  level: SystemLogLevel;
  module: string;
  action: string;
  message: string;

  stack?: string;

  requestId?: string;
  method?: string;
  path?: string;
  statusCode?: number;
  durationMs?: number;

  userId?: string;
  userRole?: UserRole;

  ip?: string;
  userAgent?: string;

  metadata?: Prisma.InputJsonValue;
}

@Injectable()
export class SystemLogsService {
  private readonly logger = new Logger(SystemLogsService.name);

  constructor(
    private readonly repository: SystemLogsRepository,
  ) {}

  /**
   * Persist a system log.
   * Database logging failures must not crash the application.
   */
  async createLog(data: CreateSystemLogInput): Promise<void> {
    try {
      await this.repository.create({
        level: data.level,
        module: data.module,
        action: data.action,
        message: data.message,
        stack: data.stack,
        requestId: data.requestId,
        method: data.method,
        path: data.path,
        statusCode: data.statusCode,
        durationMs: data.durationMs,
        userId: data.userId,
        userRole: data.userRole,
        ip: data.ip,
        userAgent: data.userAgent,
        metadata: data.metadata,
      });
    } catch (error) {
      this.logger.error(
        'Failed to persist system log',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  async logDebug(
    module: string,
    action: string,
    message: string,
    metadata?: Prisma.InputJsonValue,
  ): Promise<void> {
    await this.createLog({
      level: SystemLogLevel.DEBUG,
      module,
      action,
      message,
      metadata,
    });
  }

  async logInfo(
    module: string,
    action: string,
    message: string,
    metadata?: Prisma.InputJsonValue,
  ): Promise<void> {
    await this.createLog({
      level: SystemLogLevel.INFO,
      module,
      action,
      message,
      metadata,
    });
  }

  async logWarning(
    module: string,
    action: string,
    message: string,
    metadata?: Prisma.InputJsonValue,
  ): Promise<void> {
    await this.createLog({
      level: SystemLogLevel.WARN,
      module,
      action,
      message,
      metadata,
    });
  }

  async logError(
    module: string,
    action: string,
    message: string,
    error?: unknown,
    metadata?: Prisma.InputJsonValue,
  ): Promise<void> {
    await this.createLog({
      level: SystemLogLevel.ERROR,
      module,
      action,
      message,
      stack: error instanceof Error ? error.stack : undefined,
      metadata,
    });
  }

  async logFatal(
    module: string,
    action: string,
    message: string,
    error?: unknown,
    metadata?: Prisma.InputJsonValue,
  ): Promise<void> {
    await this.createLog({
      level: SystemLogLevel.FATAL,
      module,
      action,
      message,
      stack: error instanceof Error ? error.stack : undefined,
      metadata,
    });
  }

  // Admin retrieval methods

  async findAll(filters: SystemLogFilters = {}) {
    const [data, total] = await Promise.all([
      this.repository.findMany(filters),
      this.repository.count(filters),
    ]);

    const page = Math.max(1, filters.page ?? 1);
    const limit = Math.min(100, Math.max(1, filters.limit ?? 20));

    return {
      data,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findById(id: string) {
    return this.repository.findById(id);
  }

  async getStatistics(filters: SystemLogFilters = {}) {
    const [total, grouped] = await Promise.all([
      this.repository.count(filters),
      this.repository.countByLevel(filters),
    ]);

    const byLevel = Object.fromEntries(
      grouped.map((item) => [
        item.level,
        item._count._all,
      ]),
    );

    return {
      total,
      byLevel: {
        DEBUG: byLevel.DEBUG ?? 0,
        INFO: byLevel.INFO ?? 0,
        WARN: byLevel.WARN ?? 0,
        ERROR: byLevel.ERROR ?? 0,
        FATAL: byLevel.FATAL ?? 0,
      },
    };
  }

  async findLatest(limit = 10) {
    return this.repository.findLatest(limit);
  }
}
