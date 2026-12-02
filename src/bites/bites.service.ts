
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ConflictException,
  Logger,
} from '@nestjs/common';

import { BitesRepository } from './bites.repository.js';
import { GetBitesDto } from './dto/get-bites.dto.js';
import { CreateBiteDto } from './dto/create-bite.dto.js';
import { UpdateBiteDto } from './dto/update-bite.dto.js';

import { BiteStatus } from '../generated/prisma/client.js';
import { EmailService } from '../email/email.service.js';
import { UserActivityLogsService } from '../logs/user-activity-logs/user-activity-logs.service.js';

@Injectable()
export class BitesService {
  private readonly logger = new Logger(BitesService.name);

  constructor(
    private readonly bitesRepository: BitesRepository,
    private readonly emailService: EmailService,
    private readonly userActivityLogsService: UserActivityLogsService,
  ) {}

  // =====================================================
  // PUBLIC - BROWSE BITES
  // =====================================================

  async findPublicBites(query: GetBitesDto) {
    return this.bitesRepository.findPublicBites(query);
  }

  // =====================================================
  // PUBLIC - BITE DETAILS
  // =====================================================

  async findPublicBiteById(id: string) {
    const bite = await this.bitesRepository.findPublicById(id);

    if (!bite) {
      throw new NotFoundException('Bite not found');
    }

    return bite;
  }

  // =====================================================
  // ADMIN - LIST ALL BITES
  // =====================================================

  async findAll(query: GetBitesDto) {
    return this.bitesRepository.findAll(query);
  }

  // =====================================================
// ADMIN - VIEW DELETED BITES (TRASH)
// =====================================================

async findDeletedBites(query: GetBitesDto) {
  return this.bitesRepository.findDeletedBites(query);
}

  // =====================================================
  // ADMIN - STATISTICS
  // =====================================================

  async getStats() {
    return this.bitesRepository.getStats();
  }

  // =====================================================
  // ADMIN - BITE DETAILS
  // =====================================================

  async findById(id: string) {
    const bite = await this.bitesRepository.findById(id);

    if (!bite) {
      throw new NotFoundException('Bite not found');
    }

    return bite;
  }

  // =====================================================
  // USER / ADMIN - CREATE BITE
  // =====================================================

  async create(
    data: CreateBiteDto,
    hostId: string,
    options?: {
      allowAdminHost?: boolean;
    },
  ) {
    this.validateDates(data.startDate, data.endDate);

    if (data.maxParticipants < 1) {
      throw new BadRequestException(
        'Maximum participants must be at least 1',
      );
    }

    const host = await this.bitesRepository.findHost(hostId);

    if (!host) {
      throw new NotFoundException('Host not found');
    }

    if (!host.isActive) {
      throw new BadRequestException(
        'Cannot create a Bite for an inactive host',
      );
    }

    const isRegularUser = host.role === 'USER';

    const isAdmin = [
      'ADMIN',
      'SUPER_ADMIN',
    ].includes(host.role);

    if (
      !isRegularUser &&
      !(options?.allowAdminHost && isAdmin)
    ) {
      throw new BadRequestException(
        'The host must have an active USER account or be an administrator creating the Bite for themselves',
      );
    }

    const bite = await this.bitesRepository.create({
      ...data,
      hostId,
      status: BiteStatus.PUBLISHED,
      isPublic: true,
    });

    await this.userActivityLogsService.logCreate(
      hostId,
      host.role,
      'BITE',
      bite.id,
      `Created a new Bite: ${bite.title}`,
      {
        title: bite.title,
        status: bite.status,
        maxParticipants: bite.maxParticipants,
        city: bite.city,
      },
    );

    return bite;
  }

  // =====================================================
  // ADMIN - UPDATE BITE
  // =====================================================

  async update(id: string, data: UpdateBiteDto) {
    const existing = await this.findById(id);

    if (existing.deletedAt) {
      throw new BadRequestException(
        'A deleted Bite cannot be updated',
      );
    }

    if (data.startDate || data.endDate) {
      this.validateDates(
        data.startDate ?? existing.startDate.toISOString(),
        data.endDate ?? existing.endDate.toISOString(),
      );
    }

    if (
      data.maxParticipants !== undefined &&
      data.maxParticipants < 1
    ) {
      throw new BadRequestException(
        'Maximum participants must be at least 1',
      );
    }

    if (data.hostId) {
      const host = await this.bitesRepository.findHost(data.hostId);

      if (!host) {
        throw new NotFoundException('Host not found');
      }

      if (!host.isActive || host.role !== 'USER') {
        throw new BadRequestException(
          'Invalid host account. The host must be an active USER account.',
        );
      }
    }

    return this.bitesRepository.update(id, data);
  }

  // =====================================================
  // ADMIN - UPDATE BITE STATUS
  // =====================================================

  async updateStatus(id: string, status: BiteStatus) {
    const bite = await this.findById(id);

    if (bite.deletedAt) {
      throw new BadRequestException(
        'A deleted Bite status cannot be changed',
      );
    }

    if (bite.status === BiteStatus.CANCELLED) {
      throw new BadRequestException(
        'A cancelled Bite cannot be changed through this endpoint',
      );
    }

    if (
      bite.status === BiteStatus.COMPLETED &&
      status !== BiteStatus.COMPLETED
    ) {
      throw new BadRequestException(
        'A completed Bite cannot be reopened through this endpoint',
      );
    }

    return this.bitesRepository.updateStatus(id, status);
  }

  // =====================================================
  // ADMIN - PARTICIPANTS
  // =====================================================

  async findParticipants(id: string) {
    await this.findById(id);

    return this.bitesRepository.findParticipants(id);
  }

  // =====================================================
  // ADMIN - JOIN REQUESTS
  // =====================================================

  async findJoinRequests(id: string) {
    await this.findById(id);

    return this.bitesRepository.findJoinRequests(id);
  }

  // =====================================================
  // ADMIN - PAYMENTS
  // =====================================================

  async findPayments(id: string) {
    await this.findById(id);

    return this.bitesRepository.findPayments(id);
  }

  // =====================================================
  // VALIDATION
  // =====================================================

  private validateDates(startDate: string, endDate: string) {
    const start = new Date(startDate);
    const end = new Date(endDate);

    if (
      Number.isNaN(start.getTime()) ||
      Number.isNaN(end.getTime())
    ) {
      throw new BadRequestException('Invalid Bite date');
    }

    if (end <= start) {
      throw new BadRequestException(
        'Bite end date must be after its start date',
      );
    }
  }

  // =====================================================
  // USER - BOOK A BITE
  // =====================================================

async createBooking(
  biteId: string,
  userId: string,
  guestCount: number,
) {
  if (!Number.isInteger(guestCount) || guestCount < 1) {
    throw new BadRequestException(
      'Guest count must be at least 1',
    );
  }

  this.logger.log(
    `Starting booking | Bite ID: ${biteId} | User ID: ${userId}`,
  );

  const user = await this.bitesRepository.findHost(userId);

  if (!user || !user.isActive || user.role !== 'USER') {
    throw new BadRequestException(
      'Only active user accounts can book a Bite',
    );
  }

  // Create booking in database
  const booking = await this.bitesRepository.createBooking(
    biteId,
    userId,
    guestCount,
  );

  this.logger.log(
    `BOOKING CREATED SUCCESSFULLY | Booking ID: ${booking.id}`,
  );

  // Log recipient details
  if (!booking.user.email) {
    this.logger.warn(
      `BOOKING EMAIL SKIPPED | Booking ID: ${booking.id} | Reason: User email is missing`,
    );

    return booking;
  }

  this.logger.log(
    `BOOKING EMAIL TRIGGERED | Booking ID: ${booking.id} | Recipient: ${booking.user.email}`,
  );

  const location = [
    booking.bite.venueName,
    booking.bite.city,
  ]
    .filter(Boolean)
    .join(', ');

  try {
    const emailSent =
      await this.emailService.sendBookingConfirmation({
        to: booking.user.email,
        userName: booking.user.fullName,
        biteTitle: booking.bite.title,
        bookingId: booking.id,
        guestCount: booking.guestCount,
        startDate: booking.bite.startDate,
        endDate: booking.bite.endDate,
        location: location || 'Location to be confirmed',
      });

    if (emailSent) {
      this.logger.log(
        `BOOKING EMAIL SUCCESS | Booking ID: ${booking.id} | Recipient: ${booking.user.email}`,
      );
    } else {
      this.logger.error(
        `BOOKING EMAIL FAILED | Booking ID: ${booking.id} | Recipient: ${booking.user.email}`,
      );
    }
  } catch (error) {
    this.logger.error(
      `BOOKING EMAIL ERROR | Booking ID: ${booking.id} | Error: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }

  return booking;
}

  // =====================================================
  // HOST - DELETE OWN BITE
  // =====================================================

  async deleteOwnBite(biteId: string, hostId: string) {
  const [bite, host] = await Promise.all([
    this.bitesRepository.findById(biteId),
    this.bitesRepository.findHost(hostId),
  ]);

  if (!bite || bite.deletedAt) {
    throw new NotFoundException('Bite not found');
  }

  if (!host || !host.isActive || host.role !== 'USER') {
    throw new BadRequestException(
      'Only active user accounts can delete their own Bites',
    );
  }

  if (bite.hostId !== hostId) {
    throw new BadRequestException(
      'You can only delete a Bite that you host',
    );
  }

  let deletedBite;

  try {
    // The confirmed-booking check and soft deletion happen
    // together inside the repository transaction.
    deletedBite = await this.bitesRepository.softDeleteOwnBite(
      biteId,
      hostId,
    );
  } catch (error) {
    // Handle PostgreSQL/Prisma Serializable transaction conflicts.
    if (
      error &&
      typeof error === 'object' &&
      'code' in error &&
      error.code === 'P2034'
    ) {
      throw new ConflictException(
        'The Bite changed while deletion was being processed. Please try again.',
      );
    }

    throw error;
  }

  if (!deletedBite) {
    throw new NotFoundException(
      'Bite not found or already deleted',
    );
  }

  await this.userActivityLogsService.logDelete(
    hostId,
    host.role,
    'BITE',
    deletedBite.id,
    `Host deleted Bite: ${bite.title}`,
    {
      title: bite.title,
      status: bite.status,
      isPublic: bite.isPublic,
      hostId: bite.hostId,
      maxParticipants: bite.maxParticipants,
      city: bite.city,
      startDate: bite.startDate.toISOString(),
      endDate: bite.endDate.toISOString(),
    },
  );

  this.logger.log(
    `Bite ${deletedBite.id} deleted by host ${hostId}`,
  );

  return {
    success: true,
    message: 'Bite moved to Trash successfully',
    biteId: deletedBite.id,
  };
}

  // =====================================================
  // SUPER ADMIN - DELETE BITE
  // =====================================================

  async deleteBite(biteId: string, adminId: string) {
    const [bite, admin] = await Promise.all([
      this.bitesRepository.findById(biteId),
      this.bitesRepository.findHost(adminId),
    ]);

    if (!bite) {
      throw new NotFoundException('Bite not found');
    }

    if (!admin || !admin.isActive || admin.role !== 'SUPER_ADMIN') {
      throw new BadRequestException(
        'Only an active Super Admin can delete a Bite',
      );
    }

    if (bite.deletedAt) {
      throw new NotFoundException(
        'Bite not found or already deleted',
      );
    }

    // Admin deletion preserves confirmed bookings and all related history.
    const deletedBite = await this.bitesRepository.softDeleteBite(
      biteId,
      adminId,
    );

    if (!deletedBite) {
      throw new NotFoundException(
        'Bite not found or already deleted',
      );
    }

    await this.userActivityLogsService.logDelete(
      adminId,
      admin.role,
      'BITE',
      deletedBite.id,
      `Super Admin deleted Bite: ${bite.title}`,
      {
        title: bite.title,
        status: bite.status,
        isPublic: bite.isPublic,
        hostId: bite.hostId,
        maxParticipants: bite.maxParticipants,
        city: bite.city,
        startDate: bite.startDate.toISOString(),
        endDate: bite.endDate.toISOString(),
      },
    );

    this.logger.log(
      `Bite ${deletedBite.id} deleted by Super Admin ${adminId}`,
    );

    return {
      success: true,
      message: 'Bite moved to Trash successfully',
      biteId: deletedBite.id,
    };
  }

  // =====================================================
// SYSTEM - EXPIRE BITES
// =====================================================

async expireBites() {
  const result = await this.bitesRepository.expireBites();

  if (result.count > 0) {
    this.logger.log(
      `Automatically completed ${result.count} expired Bite(s).`,
    );
  }

  return result.count;
}
}
