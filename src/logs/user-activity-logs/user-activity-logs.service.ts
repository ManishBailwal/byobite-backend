
import { Injectable, Logger } from '@nestjs/common';

import {
  type Prisma,
  UserActivityAction,
  type UserRole,
} from '../../generated/prisma/client.js';

import {
  UserActivityLogsRepository,
  type UserActivityLogFilters,
} from './user-activity-logs.repository.js';

export interface CreateUserActivityLogInput {
  actorId?: string;
  actorRole?: UserRole;

  action: UserActivityAction;
  entityType?: string;
  entityId?: string;
  description: string;

  oldValues?: Prisma.InputJsonValue;
  newValues?: Prisma.InputJsonValue;

  requestId?: string;
  ip?: string;
  userAgent?: string;

  metadata?: Prisma.InputJsonValue;
}

@Injectable()
export class UserActivityLogsService {
  private readonly logger = new Logger(UserActivityLogsService.name);

  constructor(
    private readonly repository: UserActivityLogsRepository,
  ) {}

  // -------------------- CREATE ACTIVITY LOG --------------------

  async createLog(data: CreateUserActivityLogInput): Promise<void> {
    try {
     await this.repository.create({
  ...(data.actorId && {
    actor: {
      connect: {
        id: data.actorId,
      },
    },
  }),

  actorRole: data.actorRole,
  action: data.action,
  entityType: data.entityType,
  entityId: data.entityId,
  description: data.description,
  oldValues: data.oldValues,
  newValues: data.newValues,
  requestId: data.requestId,
  ip: data.ip,
  userAgent: data.userAgent,
  metadata: data.metadata,
});
    } catch (error) {
      this.logger.error(
        'Failed to persist user activity log',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  // -------------------- LOGIN --------------------

  async logLogin(
    actorId: string,
    actorRole: UserRole,
    metadata?: Prisma.InputJsonValue,
  ) {
    return this.createLog({
      actorId,
      actorRole,
      action: UserActivityAction.LOGIN,
      description: 'User logged in',
      metadata,
    });
  }

  // -------------------- LOGOUT --------------------

  async logLogout(
    actorId: string,
    actorRole: UserRole,
    metadata?: Prisma.InputJsonValue,
  ) {
    return this.createLog({
      actorId,
      actorRole,
      action: UserActivityAction.LOGOUT,
      description: 'User logged out',
      metadata,
    });
  }

  // -------------------- CREATE --------------------

  async logCreate(
    actorId: string,
    actorRole: UserRole,
    entityType: string,
    entityId: string,
    description: string,
    newValues?: Prisma.InputJsonValue,
  ) {
    return this.createLog({
      actorId,
      actorRole,
      action: UserActivityAction.CREATE,
      entityType,
      entityId,
      description,
      newValues,
    });
  }

  // -------------------- UPDATE --------------------

  async logUpdate(
    actorId: string,
    actorRole: UserRole,
    entityType: string,
    entityId: string,
    description: string,
    oldValues?: Prisma.InputJsonValue,
    newValues?: Prisma.InputJsonValue,
  ) {
    return this.createLog({
      actorId,
      actorRole,
      action: UserActivityAction.UPDATE,
      entityType,
      entityId,
      description,
      oldValues,
      newValues,
    });
  }

  // -------------------- DELETE --------------------

  async logDelete(
    actorId: string,
    actorRole: UserRole,
    entityType: string,
    entityId: string,
    description: string,
    oldValues?: Prisma.InputJsonValue,
  ) {
    return this.createLog({
      actorId,
      actorRole,
      action: UserActivityAction.DELETE,
      entityType,
      entityId,
      description,
      oldValues,
    });
  }

  // -------------------- LIST ACTIVITIES --------------------

  async findAll(filters: UserActivityLogFilters = {}) {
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

  // -------------------- ACTIVITY DETAILS --------------------

  async findById(id: string) {
    return this.repository.findById(id);
  }

  // -------------------- STATISTICS --------------------

  async getStatistics(filters: UserActivityLogFilters = {}) {
    const [total, grouped] = await Promise.all([
      this.repository.count(filters),
      this.repository.countByAction(filters),
    ]);

    const byAction = Object.fromEntries(
      grouped.map((item) => [
        item.action,
        item._count._all,
      ]),
    );

    return {
      total,
      byAction: {
        LOGIN: byAction.LOGIN ?? 0,
        LOGOUT: byAction.LOGOUT ?? 0,
        CREATE: byAction.CREATE ?? 0,
        UPDATE: byAction.UPDATE ?? 0,
        DELETE: byAction.DELETE ?? 0,
        VIEW: byAction.VIEW ?? 0,
        APPROVE: byAction.APPROVE ?? 0,
        REJECT: byAction.REJECT ?? 0,
        SUSPEND: byAction.SUSPEND ?? 0,
        ACTIVATE: byAction.ACTIVATE ?? 0,
        DEACTIVATE: byAction.DEACTIVATE ?? 0,
        PAYMENT: byAction.PAYMENT ?? 0,
        OTHER: byAction.OTHER ?? 0,
      },
    };
  }

  // -------------------- LATEST ACTIVITIES --------------------

  async findLatest(limit = 10) {
    return this.repository.findLatest(limit);
  }
}
