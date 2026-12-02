
import { Injectable } from '@nestjs/common';

import { PrismaService } from '../../prisma/prisma.service.js';
import {
  type Prisma,
  type UserRole,
  type UserActivityAction,
} from '../../generated/prisma/client.js';

export interface UserActivityLogFilters {
  actorId?: string;
  actorRole?: UserRole;
  action?: UserActivityAction;
  entityType?: string;
  entityId?: string;
  requestId?: string;
  search?: string;
  from?: Date;
  to?: Date;
  page?: number;
  limit?: number;
  sortOrder?: 'asc' | 'desc';
}

@Injectable()
export class UserActivityLogsRepository {
  constructor(private readonly prisma: PrismaService) {}

  // -------------------- BUILD FILTERS --------------------

  private buildWhere(
    filters: UserActivityLogFilters = {},
  ): Prisma.UserActivityLogWhereInput {
    const {
      actorId,
      actorRole,
      action,
      entityType,
      entityId,
      requestId,
      search,
      from,
      to,
    } = filters;

    return {
      ...(actorId && { actorId }),
      ...(actorRole && { actorRole }),
      ...(action && { action }),

      ...(entityType && {
        entityType: {
          contains: entityType,
          mode: 'insensitive',
        },
      }),

      ...(entityId && { entityId }),
      ...(requestId && { requestId }),

      ...((from || to) && {
        createdAt: {
          ...(from && { gte: from }),
          ...(to && { lte: to }),
        },
      }),

      ...(search && {
        OR: [
          {
            description: {
              contains: search,
              mode: 'insensitive',
            },
          },
          {
            entityType: {
              contains: search,
              mode: 'insensitive',
            },
          },
          {
            entityId: {
              contains: search,
              mode: 'insensitive',
            },
          },
        ],
      }),
    };
  }

  // -------------------- CREATE ACTIVITY LOG --------------------

  async create(data: Prisma.UserActivityLogCreateInput) {
    return this.prisma.userActivityLog.create({
      data,
    });
  }

  // -------------------- FIND ALL ACTIVITIES --------------------

  async findMany(filters: UserActivityLogFilters = {}) {
    const page = Math.max(1, filters.page ?? 1);
    const limit = Math.min(100, Math.max(1, filters.limit ?? 20));

    return this.prisma.userActivityLog.findMany({
      where: this.buildWhere(filters),

      // Fetch actor information along with each activity log.
      include: {
        actor: {
          select: {
            id: true,
            fullName: true,
            email: true,
          },
        },
      },

      skip: (page - 1) * limit,
      take: limit,

      orderBy: {
        createdAt: filters.sortOrder ?? 'desc',
      },
    });
  }

  // -------------------- FIND ACTIVITY BY ID --------------------

  async findById(id: string) {
    return this.prisma.userActivityLog.findUnique({
      where: { id },

      include: {
        actor: {
          select: {
            id: true,
            fullName: true,
            email: true,
          },
        },
      },
    });
  }

  // -------------------- COUNT ACTIVITIES --------------------

  async count(filters: UserActivityLogFilters = {}) {
    return this.prisma.userActivityLog.count({
      where: this.buildWhere(filters),
    });
  }

  // -------------------- COUNT BY ACTION --------------------

  async countByAction(filters: UserActivityLogFilters = {}) {
    return this.prisma.userActivityLog.groupBy({
      by: ['action'],
      where: this.buildWhere(filters),
      _count: {
        _all: true,
      },
    });
  }

  // -------------------- LATEST ACTIVITIES --------------------

  async findLatest(limit = 10) {
    return this.prisma.userActivityLog.findMany({
      take: Math.min(100, Math.max(1, limit)),

      orderBy: {
        createdAt: 'desc',
      },

      include: {
        actor: {
          select: {
            id: true,
            fullName: true,
            email: true,
          },
        },
      },
    });
  }
}
