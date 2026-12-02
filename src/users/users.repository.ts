
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  // Find a user by email
  async findByEmail(email: string) {
    return this.prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
    });
  }

  // Find a user by phone
  async findByPhone(phone: string) {
    return this.prisma.user.findUnique({
      where: { phone },
    });
  }

  // Find a user by ID
  async findById(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
    });
  }

  // Create a new user
  async create(data: {
    fullName: string;
    email: string;
    passwordHash?: string;
    phone: string;
  }) {
    return this.prisma.user.create({
      data: {
        fullName: data.fullName.trim(),
        email: data.email.toLowerCase().trim(),
        passwordHash: data.passwordHash,
        phone: data.phone.trim(),
      },
    });
  }

  // Update user details
  async update(
    id: string,
    data: {
      fullName?: string;
      email?: string;
      phone?: string;
      bio?: string;
      profileImage?: string;
    },
  ) {
    return this.prisma.user.update({
      where: { id },
      data: {
        ...data,
        email: data.email?.toLowerCase().trim(),
        phone: data.phone?.trim(),
      },
    });
  }

  // Check whether an email already exists
  async emailExists(email: string) {
    const user = await this.findByEmail(email);
    return Boolean(user);
  }

  // Check whether a phone number already exists
  async phoneExists(phone: string) {
    const user = await this.findByPhone(phone.trim());
    return Boolean(user);
  }

    // Get dashboard data for the authenticated user
  async getDashboard(userId: string) {
    const now = new Date();

    const [user, hostedBites, bookings] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          fullName: true,
          email: true,
          profileImage: true,
          bio: true,
        },
      }),

      this.prisma.bite.findMany({
        where: {
          hostId: userId,
        },
        orderBy: {
          startDate: 'asc',
        },
      }),

      this.prisma.booking.findMany({
        where: {
          userId,
          status: 'CONFIRMED',
        },
        include: {
          bite: {
            include: {
              host: {
                select: {
                  id: true,
                  fullName: true,
                  profileImage: true,
                },
              },
            },
          },
        },
        orderBy: {
          bite: {
            startDate: 'asc',
          },
        },
      }),
    ]);

    if (!user) {
      return null;
    }

    const joinedBites = bookings.map((booking) => ({
      ...booking.bite,
      bookingId: booking.id,
      guestCount: booking.guestCount,
      bookingStatus: booking.status,
    }));

    // Upcoming hosted events that are still active.
    const upcomingHostedBites = hostedBites.filter(
      (bite) =>
        bite.startDate > now &&
        ['PUBLISHED', 'FULL'].includes(bite.status),
    );

    // Upcoming events the user has booked.
  const upcomingJoinedBites = joinedBites.filter(
  (bite) =>
    bite.startDate > now &&
    ['PUBLISHED', 'FULL'].includes(bite.status),
);

    const upcomingBites = [
      ...upcomingHostedBites.map((bite) => ({
        ...bite,
        activityType: 'HOSTED' as const,
      })),
      ...upcomingJoinedBites.map((bite) => ({
        ...bite,
        activityType: 'JOINED' as const,
      })),
    ].sort(
      (a, b) =>
        a.startDate.getTime() - b.startDate.getTime(),
    );

    return {
      user,
      stats: {
        upcoming: upcomingBites.length,
        joined: joinedBites.length,
        hosted: hostedBites.length,
        total: joinedBites.length + hostedBites.length,
      },
      upcomingBites,
      joinedBites,
      hostedBites,
    };
  }

    // Get Bite details for the authenticated host or confirmed guest
  async getBiteDetails(userId: string, biteId: string) {
    const bite = await this.prisma.bite.findUnique({
      where: {
        id: biteId,
      },
      include: {
        host: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            profileImage: true,
            bio: true,
          },
        },
      },
    });

    if (!bite) {
      return null;
    }

    // HOST ACCESS
    if (bite.hostId === userId) {
      const participants = await this.prisma.booking.findMany({
        where: {
          biteId,
          status: 'CONFIRMED',
        },
        select: {
          id: true,
          userId: true,
          guestCount: true,
          status: true,
          createdAt: true,

          user: {
            select: {
              id: true,
              fullName: true,
              email: true,
              phone: true,
              profileImage: true,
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
          createdAt: 'asc',
        },
      });

      return {
        role: 'HOST',
        bite,
        participants,
      };
    }

    // GUEST ACCESS: only the authenticated user's confirmed booking
    const booking = await this.prisma.booking.findFirst({
      where: {
        biteId,
        userId,
        status: 'CONFIRMED',
      },
      select: {
        id: true,
        guestCount: true,
        status: true,
        createdAt: true,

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
    });

    if (!booking) {
      return null;
    }

    return {
      role: 'GUEST',
      bite,
      booking,
    };
  }
}
