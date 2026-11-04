
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Logger,
} from '@nestjs/common';

import { BitesRepository } from './bites.repository.js';
import { GetBitesDto } from './dto/get-bites.dto.js';
import { CreateBiteDto } from './dto/create-bite.dto.js';
import { UpdateBiteDto } from './dto/update-bite.dto.js';

import { BiteStatus } from '../generated/prisma/client.js';
import { EmailService } from '../email/email.service.js';

@Injectable()
export class BitesService {
  private readonly logger = new Logger(BitesService.name);

  constructor(
    private readonly bitesRepository: BitesRepository,
    private readonly emailService: EmailService,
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

    // Host ID is supplied by the authenticated controller.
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

    return this.bitesRepository.create({
      ...data,
      hostId,
      status: BiteStatus.PUBLISHED,
      isPublic: true,
    });
  }

  // =====================================================
  // ADMIN - UPDATE BITE
  // =====================================================

  async update(id: string, data: UpdateBiteDto) {
    const existing = await this.findById(id);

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

    const user = await this.bitesRepository.findHost(userId);

    if (!user || !user.isActive || user.role !== 'USER') {
      throw new BadRequestException(
        'Only active user accounts can book a Bite',
      );
    }

    // Create the booking and commit the database transaction first.
    const booking = await this.bitesRepository.createBooking(
      biteId,
      userId,
      guestCount,
    );

    // Send confirmation email only after successful booking.
    if (booking.user.email) {
      const location = [
        booking.bite.venueName,
        booking.bite.city,
      ]
        .filter(Boolean)
        .join(', ');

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

      if (!emailSent) {
        this.logger.warn(
          `Booking ${booking.id} confirmed, but confirmation email could not be sent.`,
        );
      }
    } else {
      this.logger.warn(
        `Booking ${booking.id} confirmed, but the user has no email address.`,
      );
    }

    // Return the original booking response to the frontend.
    return booking;
  }
}
