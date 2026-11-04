
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

import { Prisma } from '../generated/prisma/client.js';


@Injectable()
export class AdminRepository {
  constructor(private readonly prisma: PrismaService) {}

  // -------------------- DASHBOARD --------------------

  async getDashboardStats() {
    const [
      totalUsers,
      totalBites,
      totalBookings,
      totalJoinRequests,
      totalPayments,
      usersByRole,
      bitesByStatus,
      bookingsByStatus,
      paymentsByStatus,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.bite.count(),
      this.prisma.booking.count(),
      this.prisma.joinRequest.count(),
      this.prisma.payment.count(),

      this.prisma.user.groupBy({
        by: ['role'],
        _count: { _all: true },
      }),

      this.prisma.bite.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),

      this.prisma.booking.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),

      this.prisma.payment.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
    ]);

    return {
      totalUsers,
      totalBites,
      totalBookings,
      totalJoinRequests,
      totalPayments,
      usersByRole,
      bitesByStatus,
      bookingsByStatus,
      paymentsByStatus,
    };
  }

  // -------------------- USER MANAGEMENT --------------------

  async findAllUsers(params: {
    page: number;
    limit: number;
    search?: string;
    role?: 'USER' | 'ADMIN' | 'SUPER_ADMIN';
    isActive?: boolean;
  }) {
    const { page, limit, search, role, isActive } = params;

    const where = {
      ...(search
        ? {
            OR: [
              {
                fullName: {
                  contains: search,
                  mode: 'insensitive' as const,
                },
              },
              {
                email: {
                  contains: search,
                  mode: 'insensitive' as const,
                },
              },
              {
                phone: {
                  contains: search,
                },
              },
            ],
          }
        : {}),
      ...(role ? { role } : {}),
      ...(isActive !== undefined ? { isActive } : {}),
    };

    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: {
          createdAt: 'desc',
        },
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          profileImage: true,
          role: true,
          isActive: true,
          isEmailVerified: true,
          isPhoneVerified: true,
          isTestAccount: true,
          suspendedAt: true,
          suspensionReason: true,
          createdAt: true,
        },
      }),

      this.prisma.user.count({ where }),
    ]);

    return {
      users,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  // -------------------- USER PROFILE --------------------

  async findUserDetails(userId: string) {
    return this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        profileImage: true,
        bio: true,
        role: true,
        isActive: true,
        isEmailVerified: true,
        isPhoneVerified: true,
        ageVerifiedAt: true,
        isTestAccount: true,
        testAccountAt: true,
        suspendedAt: true,
        suspendedBy: true,
        suspensionReason: true,
        createdAt: true,
        updatedAt: true,

        _count: {
          select: {
            hostedBites: true,
            joinRequests: true,
            bookings: true,
            payments: true,
            reviewsGiven: true,
            reviewsReceived: true,
          },
        },
      },
    });
  }

  // -------------------- SUSPEND USER --------------------

  async suspendUser(
    userId: string,
    adminId: string,
    reason: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: userId },
        data: {
          isActive: false,
          suspendedAt: new Date(),
          suspendedBy: adminId,
          suspensionReason: reason,
          tokenVersion: {
            increment: 1,
          },
        },
        select: {
          id: true,
          fullName: true,
          email: true,
          isActive: true,
          suspendedAt: true,
          suspensionReason: true,
        },
      });

      await tx.refreshToken.updateMany({
        where: {
          userId,
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
        },
      });

      return user;
    });
  }

  // -------------------- ACTIVATE USER --------------------

  async activateUser(userId: string) {
    return this.prisma.user.update({
      where: { id: userId },
      data: {
        isActive: true,
        suspendedAt: null,
        suspendedBy: null,
        suspensionReason: null,
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        isActive: true,
      },
    });
  }

  // -------------------- TEST ACCOUNT --------------------

async toggleTestAccount(
  userId: string,
  isTestAccount: boolean,
) {
  return this.prisma.user.update({
    where: { id: userId },
    data: {
      isTestAccount,
      testAccountAt: isTestAccount ? new Date() : null,
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      isTestAccount: true,
      testAccountAt: true,
    },
  });
}


  // -------------------- ADMIN MANAGEMENT --------------------

  async createAdmin(data: {
    fullName: string;
    email: string;
    phone: string;
    passwordHash: string;
  }) {
    return this.prisma.user.create({
      data: {
        fullName: data.fullName,
        email: data.email,
        phone: data.phone,
        passwordHash: data.passwordHash,
        role: 'ADMIN',
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
    });
  }

  async findAllAdmins(params: {
    page: number;
    limit: number;
    search?: string;
  }) {
    const { page, limit, search } = params;

    const where: Prisma.UserWhereInput = {
      role: {
        in: ['ADMIN', 'SUPER_ADMIN'],
      },
      ...(search
        ? {
            OR: [
              {
                fullName: {
                  contains: search,
                  mode: 'insensitive',
                },
              },
              {
                email: {
                  contains: search,
                  mode: 'insensitive',
                },
              },
              {
                phone: {
                  contains: search,
                },
              },
            ],
          }
        : {}),
    };

    const [admins, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: {
          createdAt: 'desc',
        },
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          role: true,
          isActive: true,
          isEmailVerified: true,
          createdAt: true,
        },
      }),

      this.prisma.user.count({ where }),
    ]);

    return {
      admins,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async deactivateAdmin(
    userId: string,
    superAdminId: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          role: true,
          isActive: true,
        },
      });

      if (!target || target.role !== 'ADMIN') {
        return null;
      }

      if (!target.isActive) {
        return null;
      }

      const now = new Date();

      const result = await tx.user.updateMany({
        where: {
          id: userId,
          role: 'ADMIN',
          isActive: true,
        },
        data: {
          isActive: false,
          suspendedAt: now,
          suspendedBy: superAdminId,
          suspensionReason: 'Administrator account deactivated',
          tokenVersion: {
            increment: 1,
          },
        },
      });

      if (result.count === 0) {
        return null;
      }

      await tx.refreshToken.updateMany({
        where: {
          userId,
          revokedAt: null,
        },
        data: {
          revokedAt: now,
        },
      });

      return tx.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          fullName: true,
          email: true,
          role: true,
          isActive: true,
          suspendedAt: true,
        },
      });
    });
  }

}
