
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { SystemLogLevel } from '../../generated/prisma/client.js';

export interface SystemLogFilters {
  level?: SystemLogLevel;
  module?: string;
  action?: string;
  userId?: string;
  requestId?: string;
  statusCode?: number;
  search?: string;
  from?: Date;
  to?: Date;
  page?: number;
  limit?: number;
  sortOrder?: 'asc' | 'desc';
}

@Injectable()
export class SystemLogsRepository {
  constructor(private readonly prisma: PrismaService) {}

  // Build reusable Prisma filters
  private buildWhere(
    filters: SystemLogFilters = {},
  ): Prisma.SystemLogWhereInput {
    const {
      level,
      module,
      action,
      userId,
      requestId,
      statusCode,
      search,
      from,
      to,
    } = filters;

    const where: Prisma.SystemLogWhereInput = {
      ...(level && { level }),
      ...(module && {
        module: { contains: module, mode: 'insensitive' },
      }),
      ...(action && {
        action: { contains: action, mode: 'insensitive' },
      }),
      ...(userId && { userId }),
      ...(requestId && { requestId }),
      ...(statusCode !== undefined && { statusCode }),
      ...((from || to) && {
        createdAt: {
          ...(from && { gte: from }),
          ...(to && { lte: to }),
        },
      }),
      ...(search && {
        OR: [
          { message: { contains: search, mode: 'insensitive' } },
          { module: { contains: search, mode: 'insensitive' } },
          { action: { contains: search, mode: 'insensitive' } },
          { path: { contains: search, mode: 'insensitive' } },
        ],
      }),
    };

    return where;
  }

  // Create a system log
  async create(data: Prisma.SystemLogCreateInput) {
    return this.prisma.systemLog.create({
      data,
    });
  }

  // Retrieve logs with filters and pagination
  async findMany(filters: SystemLogFilters = {}) {
    const page = Math.max(1, filters.page ?? 1);
    const limit = Math.min(100, Math.max(1, filters.limit ?? 20));

    const where = this.buildWhere(filters);

    return this.prisma.systemLog.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: {
        createdAt: filters.sortOrder ?? 'desc',
      },
    });
  }

  // Find a specific log
  async findById(id: string) {
    return this.prisma.systemLog.findUnique({
      where: { id },
    });
  }

  // Count logs matching filters
  async count(filters: SystemLogFilters = {}) {
    return this.prisma.systemLog.count({
      where: this.buildWhere(filters),
    });
  }

  // Group logs by severity
  async countByLevel(filters: SystemLogFilters = {}) {
    return this.prisma.systemLog.groupBy({
      by: ['level'],
      where: this.buildWhere(filters),
      _count: {
        _all: true,
      },
    });
  }

  // Get latest logs
  async findLatest(limit = 10) {
    return this.prisma.systemLog.findMany({
      take: Math.min(100, Math.max(1, limit)),
      orderBy: {
        createdAt: 'desc',
      },
    });
  }
}
