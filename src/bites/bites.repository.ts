
import { Injectable } from '@nestjs/common';

import {
  Prisma,
  BiteStatus,
} from '../generated/prisma/client.js';

import { PrismaService } from '../prisma/prisma.service.js';

import { GetBitesDto } from './dto/get-bites.dto.js';
import { CreateBiteDto } from './dto/create-bite.dto.js';
import { UpdateBiteDto } from './dto/update-bite.dto.js';

type CreateBiteInput = CreateBiteDto & {
  hostId: string;
  status: BiteStatus;
  isPublic: boolean;
};



@Injectable()
export class BitesRepository {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  // =====================================================
  // SHARED - BITE FILTERS
  // =====================================================

  private buildWhere(
    query: GetBitesDto,
  ): Prisma.BiteWhereInput {
    const {
      search,
      status,
      city,
      countryCode,
      category,
      startDate,
      endDate,
    } = query;

    return {
      ...(status && { status }),

      ...(city && {
        city: {
          contains: city,
          mode: 'insensitive',
        },
      }),

      ...(countryCode && {
        countryCode: countryCode.toUpperCase(),
      }),

      ...(category && {
        category: {
          contains: category,
          mode: 'insensitive',
        },
      }),

      ...(startDate || endDate
        ? {
            startDate: {
              ...(startDate && {
                gte: new Date(startDate),
              }),
              ...(endDate && {
                lte: new Date(endDate),
              }),
            },
          }
        : {}),

      ...(search && {
        OR: [
          {
            title: {
              contains: search,
              mode: 'insensitive',
            },
          },
          {
            description: {
              contains: search,
              mode: 'insensitive',
            },
          },
          {
            city: {
              contains: search,
              mode: 'insensitive',
            },
          },
          {
            category: {
              contains: search,
              mode: 'insensitive',
            },
          },
          {
            host: {
              fullName: {
                contains: search,
                mode: 'insensitive',
              },
            },
          },
        ],
      }),
    };
  }

  // =====================================================
  // PUBLIC - LIST BITES
  // =====================================================

  async findPublicBites(query: GetBitesDto) {
    const {
      page = 1,
      limit = 10,
      sortBy = 'createdAt',
      sortOrder = 'desc',
    } = query;

    const filters = this.buildWhere(query);

    const where: Prisma.BiteWhereInput = {
      AND: [
        filters,
        {
          isPublic: true,

          status: {
            in: [
              BiteStatus.PUBLISHED,
              BiteStatus.FULL,
            ],
          },

          host: {
            isActive: true,
          },
        },
      ],
    };

    const allowedSortFields = [
      'createdAt',
      'updatedAt',
      'startDate',
      'endDate',
      'title',
    ];

    const safeSortBy = allowedSortFields.includes(sortBy)
      ? sortBy
      : 'createdAt';

    const safeSortOrder = sortOrder === 'asc'
      ? 'asc'
      : 'desc';

    const [data, total] = await Promise.all([
      this.prisma.bite.findMany({
        where,

        include: {
          host: {
            select: {
              id: true,
              fullName: true,
              profileImage: true,
              bio: true,
            },
          },

          _count: {
            select: {
              bookings: true,
              reviews: true,
            },
          },
        },

        orderBy: {
          [safeSortBy]: safeSortOrder,
        },

        skip: (page - 1) * limit,
        take: limit,
      }),

      this.prisma.bite.count({ where }),
    ]);

    return {
      data,

      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasNextPage: page * limit < total,
        hasPreviousPage: page > 1,
      },
    };
  }

  // =====================================================
  // PUBLIC - BITE DETAILS
  // =====================================================

  async findPublicById(id: string) {
    return this.prisma.bite.findFirst({
      where: {
        id,

        isPublic: true,

        status: {
          in: [
            BiteStatus.PUBLISHED,
            BiteStatus.FULL,
          ],
        },

        host: {
          isActive: true,
        },
      },

      include: {
        host: {
          select: {
            id: true,
            fullName: true,
            profileImage: true,
            bio: true,
          },
        },

        _count: {
          select: {
            bookings: true,
            reviews: true,
          },
        },
      },
    });
  }

  // =====================================================
  // ADMIN - LIST ALL BITES
  // =====================================================

  async findAll(query: GetBitesDto) {
    const {
      page = 1,
      limit = 10,
      sortBy = 'createdAt',
      sortOrder = 'desc',
    } = query;

    const where = this.buildWhere(query);

    const allowedSortFields = [
      'createdAt',
      'updatedAt',
      'startDate',
      'endDate',
      'title',
    ];

    const safeSortBy = allowedSortFields.includes(sortBy)
      ? sortBy
      : 'createdAt';

    const safeSortOrder = sortOrder === 'asc'
      ? 'asc'
      : 'desc';

    const [data, total] = await Promise.all([
      this.prisma.bite.findMany({
        where,

        include: {
          host: {
            select: {
              id: true,
              fullName: true,
              email: true,
              phone: true,
              profileImage: true,
              isActive: true,
            },
          },

          _count: {
            select: {
              joinRequests: true,
              bookings: true,
              reviews: true,
            },
          },
        },

        orderBy: {
          [safeSortBy]: safeSortOrder,
        },

        skip: (page - 1) * limit,
        take: limit,
      }),

      this.prisma.bite.count({ where }),
    ]);

    return {
      data,

      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasNextPage: page * limit < total,
        hasPreviousPage: page > 1,
      },
    };
  }

  // =====================================================
  // ADMIN - BITE DETAILS
  // =====================================================

  async findById(id: string) {
    return this.prisma.bite.findUnique({
      where: { id },

      include: {
        host: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            profileImage: true,
            bio: true,
            isActive: true,
            isEmailVerified: true,
            isPhoneVerified: true,
          },
        },

        _count: {
          select: {
            joinRequests: true,
            bookings: true,
            payments: true,
            reviews: true,
            capacityReservations: true,
          },
        },
      },
    });
  }

  // =====================================================
  // CREATE BITE
  // =====================================================

 
async create(data: CreateBiteInput) {
  return this.prisma.bite.create({
    data: {
      ...data,

      startDate: new Date(data.startDate),
      endDate: new Date(data.endDate),

      latitude:
        data.latitude !== undefined
          ? new Prisma.Decimal(data.latitude)
          : undefined,

      longitude:
        data.longitude !== undefined
          ? new Prisma.Decimal(data.longitude)
          : undefined,
    },

    include: {
      host: {
        select: {
          id: true,
          fullName: true,
          email: true,
        },
      },
    },
  });
}


  // =====================================================
  // ADMIN - UPDATE BITE
  // =====================================================

  async update(
    id: string,
    data: UpdateBiteDto,
  ) {
    const {
      startDate,
      endDate,
      latitude,
      longitude,
      ...rest
    } = data;

    return this.prisma.bite.update({
      where: { id },

      data: {
        ...rest,

        ...(startDate && {
          startDate: new Date(startDate),
        }),

        ...(endDate && {
          endDate: new Date(endDate),
        }),

        ...(latitude !== undefined && {
          latitude: new Prisma.Decimal(latitude),
        }),

        ...(longitude !== undefined && {
          longitude: new Prisma.Decimal(longitude),
        }),
      },

      include: {
        host: {
          select: {
            id: true,
            fullName: true,
            email: true,
          },
        },
      },
    });
  }

  // =====================================================
  // ADMIN - UPDATE BITE STATUS
  // =====================================================

  async updateStatus(
    id: string,
    status: BiteStatus,
  ) {
    return this.prisma.bite.update({
      where: { id },
      data: { status },
    });
  }

  // =====================================================
  // ADMIN - BITE STATISTICS
  // =====================================================

  async getStats() {
    const [
      total,
      draft,
      published,
      full,
      cancelled,
      completed,
      upcoming,
      participants,
    ] = await Promise.all([
      this.prisma.bite.count(),

      this.prisma.bite.count({
        where: {
          status: BiteStatus.DRAFT,
        },
      }),

      this.prisma.bite.count({
        where: {
          status: BiteStatus.PUBLISHED,
        },
      }),

      this.prisma.bite.count({
        where: {
          status: BiteStatus.FULL,
        },
      }),

      this.prisma.bite.count({
        where: {
          status: BiteStatus.CANCELLED,
        },
      }),

      this.prisma.bite.count({
        where: {
          status: BiteStatus.COMPLETED,
        },
      }),

      this.prisma.bite.count({
        where: {
          startDate: {
            gt: new Date(),
          },
          status: {
            in: [
              BiteStatus.PUBLISHED,
              BiteStatus.FULL,
            ],
          },
        },
      }),

      this.prisma.booking.aggregate({
        where: {
          status: 'CONFIRMED',
        },
        _sum: {
          guestCount: true,
        },
      }),
    ]);

    return {
      total,
      draft,
      published,
      full,
      cancelled,
      completed,
      upcoming,

      totalParticipants:
        participants._sum.guestCount ?? 0,
    };
  }

  // =====================================================
  // ADMIN - PARTICIPANTS
  // =====================================================

  async findParticipants(biteId: string) {
    return this.prisma.booking.findMany({
      where: {
        biteId,
      },

      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            profileImage: true,
          },
        },

        joinRequest: {
          select: {
            id: true,
            status: true,
            introduction: true,
          },
        },

        payments: {
          select: {
            id: true,
            purpose: true,
            provider: true,
            status: true,
            amount: true,
            currency: true,
            paidAt: true,
            createdAt: true,
          },
        },
      },

      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  // =====================================================
  // ADMIN - JOIN REQUESTS
  // =====================================================

  async findJoinRequests(biteId: string) {
    return this.prisma.joinRequest.findMany({
      where: {
        biteId,
      },

      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            profileImage: true,
          },
        },

        reservation: true,
        booking: true,
      },

      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  // =====================================================
  // ADMIN - PAYMENTS
  // =====================================================

  async findPayments(biteId: string) {
    return this.prisma.payment.findMany({
      where: {
        biteId,
      },

      select: {
        id: true,
        userId: true,
        biteId: true,
        joinRequestId: true,
        bookingId: true,
        purpose: true,
        provider: true,
        status: true,
        amount: true,
        currency: true,
        paidAt: true,
        createdAt: true,

        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
          },
        },

        booking: true,
        joinRequest: true,
      },

      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  // =====================================================
  // FIND HOST
  // =====================================================

  async findHost(hostId: string) {
    return this.prisma.user.findUnique({
      where: {
        id: hostId,
      },

      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        isActive: true,
      },
    });
  }
  // =====================================================
// USER - CREATE CONFIRMED BOOKING
// =====================================================

async createBooking(
  biteId: string,
  userId: string,
  guestCount: number,
) {
  return this.prisma.$transaction(
    async (tx) => {
      const bite = await tx.bite.findUnique({
        where: { id: biteId },
        include: {
          host: {
            select: {
              id: true,
              isActive: true,
            },
          },
        },
      });

      if (!bite || !bite.isPublic) {
        throw new Error('BITE_NOT_FOUND');
      }

      if (!bite.host.isActive) {
        throw new Error('HOST_INACTIVE');
      }

      if (bite.hostId === userId) {
        throw new Error('HOST_CANNOT_BOOK_OWN_BITE');
      }

      if (bite.status !== BiteStatus.PUBLISHED) {
        throw new Error('BITE_NOT_AVAILABLE');
      }

      if (bite.startDate <= new Date()) {
        throw new Error('BITE_ALREADY_STARTED');
      }

      const existingRequest = await tx.joinRequest.findUnique({
        where: {
          biteId_userId: {
            biteId,
            userId,
          },
        },
      });

      if (existingRequest) {
        throw new Error('ALREADY_BOOKED');
      }

      const participants = await tx.booking.aggregate({
        where: {
          biteId,
          status: 'CONFIRMED',
        },
        _sum: {
          guestCount: true,
        },
      });

      const bookedGuests = participants._sum.guestCount ?? 0;
      const availableSlots = bite.maxParticipants - bookedGuests;

      if (guestCount > availableSlots) {
        throw new Error('INSUFFICIENT_CAPACITY');
      }

      // Create an internally approved JoinRequest because
      // Booking.joinRequestId is required by the current schema.
      const joinRequest = await tx.joinRequest.create({
        data: {
          biteId,
          userId,
          guestCount,
          status: 'APPROVED',
        },
      });

      const booking = await tx.booking.create({
        data: {
          biteId,
          userId,
          joinRequestId: joinRequest.id,
          guestCount,
          status: 'CONFIRMED',
        },
        include: {
          bite: {
            select: {
              id: true,
              title: true,
              startDate: true,
              endDate: true,
              city: true,
              venueName: true,
            },
          },
          user: {
            select: {
              id: true,
              fullName: true,
              email: true,
            },
          },
        },
      });

      if (bookedGuests + guestCount === bite.maxParticipants) {
        await tx.bite.update({
          where: { id: biteId },
          data: {
            status: BiteStatus.FULL,
          },
        });
      }

      return booking;
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    },
  );
}
}
