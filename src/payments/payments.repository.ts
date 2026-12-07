
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  Prisma,
  BiteStatus,
  PaymentPurpose,
  PaymentProvider,
  PaymentStatus,
  JoinRequestStatus,
  CapacityReservationStatus,
  BookingStatus,
} from '../generated/prisma/client.js';

import { PrismaService } from '../prisma/prisma.service.js';

const RESERVATION_MINUTES = 15;

@Injectable()
export class PaymentsRepository {
  constructor(private readonly prisma: PrismaService) { }

  // =====================================================
  // CREATE PENDING PAYMENT + CAPACITY RESERVATION
  // =====================================================


  async createPendingPayment(
    biteId: string,
    userId: string,
    guestCount: number,
  ) {
    if (!Number.isInteger(guestCount) || guestCount < 1) {
      throw new BadRequestException(
        'Guest count must be at least 1',
      );
    }

    return this.prisma.$transaction(
      async (tx) => {
        const now = new Date();

        // Validate customer.
        const user = await tx.user.findUnique({
          where: { id: userId },
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            role: true,
            isActive: true,
              isTestAccount: true, 
          },
        });

        if (!user || !user.isActive || user.role !== 'USER') {
          throw new BadRequestException(
            'Only active user accounts can make a booking',
          );
        }

        // Validate Bite and host.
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
          throw new NotFoundException('Bite not found');
        }

        if (!bite.host.isActive) {
          throw new BadRequestException(
            'This Bite host is inactive',
          );
        }

        if (bite.hostId === userId) {
          throw new BadRequestException(
            'You cannot book your own Bite',
          );
        }

        if (bite.status !== BiteStatus.PUBLISHED) {
          throw new BadRequestException(
            'This Bite is not available for booking',
          );
        }

        if (bite.startDate <= now) {
          throw new BadRequestException(
            'This Bite has already started',
          );
        }

        // Free Bites must use the separate free booking flow.
        if (bite.price <= 0) {
          throw new BadRequestException(
            'Free Bites cannot be booked through the payment flow',
          );
        }

        if (!bite.currency) {
          throw new BadRequestException(
            'Bite currency is not configured',
          );
        }

        // Expire old active reservations for this Bite.
        await tx.capacityReservation.updateMany({
          where: {
            biteId,
            status: CapacityReservationStatus.ACTIVE,
            expiresAt: { lte: now },
          },
          data: {
            status: CapacityReservationStatus.EXPIRED,
          },
        });

        // Reject duplicate or already-existing requests/bookings.
        const existingRequest = await tx.joinRequest.findUnique({
          where: {
            biteId_userId: {
              biteId,
              userId,
            },
          },
          include: {
            booking: true,
            reservation: true,
          },
        });

        if (existingRequest) {
          throw new ConflictException(
            existingRequest.booking
              ? 'You have already booked this Bite'
              : 'You already have a join request for this Bite',
          );
        }

        // Count confirmed guests.
        const bookings = await tx.booking.aggregate({
          where: {
            biteId,
            status: BookingStatus.CONFIRMED,
          },
          _sum: {
            guestCount: true,
          },
        });

        const bookedGuests = bookings._sum.guestCount ?? 0;

        // Count active, unexpired reservations.
        const reservations =
          await tx.capacityReservation.aggregate({
            where: {
              biteId,
              status: CapacityReservationStatus.ACTIVE,
              expiresAt: { gt: now },
            },
            _sum: {
              guestCount: true,
            },
          });

        const reservedGuests =
          reservations._sum.guestCount ?? 0;

        const availableSlots =
          bite.maxParticipants -
          bookedGuests -
          reservedGuests;

        if (guestCount > availableSlots) {
          throw new BadRequestException(
            'Not enough available spots for this Bite',
          );
        }

        // Calculate payment using host-defined Bite price.
        // Price is stored per attendee in minor currency units.
        const totalAmount = bite.price * guestCount;

        if (!Number.isSafeInteger(totalAmount)) {
          throw new BadRequestException(
            'Payment amount is invalid',
          );
        }

        // Create pending JoinRequest.
        const joinRequest = await tx.joinRequest.create({
          data: {
            biteId,
            userId,
            guestCount,
            status: JoinRequestStatus.PENDING,
          },
        });

        // Reserve capacity for 15 minutes.
        const expiresAt = new Date(
          now.getTime() +
          RESERVATION_MINUTES * 60 * 1000,
        );

        await tx.capacityReservation.create({
          data: {
            biteId,
            joinRequestId: joinRequest.id,
            guestCount,
            status: CapacityReservationStatus.ACTIVE,
            expiresAt,
          },
        });

        // Create pending Razorpay payment.
        const payment = await tx.payment.create({
          data: {
            userId,
            biteId,
            joinRequestId: joinRequest.id,
            purpose: PaymentPurpose.JOIN_FEE,
            provider: PaymentProvider.RAZORPAY,
            status: PaymentStatus.PENDING,
            amount: totalAmount,
            currency: bite.currency,
          },
        });

        return {
          payment,
          user,
          bite: {
            id: bite.id,
            title: bite.title,
            countryCode: bite.countryCode,
            price: bite.price,
            currency: bite.currency,
          },
          joinRequestId: joinRequest.id,
          guestCount,
          reservationExpiresAt: expiresAt,
        };
      },
      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.Serializable,
      },
    );
  }



  // =====================================================
  // CREATE FREE BOOKING
  // =====================================================

  async createFreeBooking(
    biteId: string,
    userId: string,
    guestCount: number,
  ) {
    if (!Number.isInteger(guestCount) || guestCount < 1) {
      throw new BadRequestException(
        'Guest count must be at least 1',
      );
    }

    return this.prisma.$transaction(
      async (tx) => {
        const now = new Date();

        // Validate customer.
        const user = await tx.user.findUnique({
          where: { id: userId },
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            role: true,
            isActive: true,
          },
        });

        if (!user || !user.isActive || user.role !== 'USER') {
          throw new BadRequestException(
            'Only active user accounts can make a booking',
          );
        }

        // Validate Bite and host.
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
          throw new NotFoundException('Bite not found');
        }

        if (!bite.host.isActive) {
          throw new BadRequestException(
            'This Bite host is inactive',
          );
        }

        if (bite.hostId === userId) {
          throw new BadRequestException(
            'You cannot book your own Bite',
          );
        }

        if (bite.status !== BiteStatus.PUBLISHED) {
          throw new BadRequestException(
            'This Bite is not available for booking',
          );
        }

        if (bite.startDate <= now) {
          throw new BadRequestException(
            'This Bite has already started',
          );
        }

        // Only free Bites can use this method.
        if (bite.price !== 0) {
          throw new BadRequestException(
            'This booking flow is only available for free Bites',
          );
        }

        // Expire old active reservations.
        await tx.capacityReservation.updateMany({
          where: {
            biteId,
            status: CapacityReservationStatus.ACTIVE,
            expiresAt: { lte: now },
          },
          data: {
            status: CapacityReservationStatus.EXPIRED,
          },
        });

        // Reject duplicate requests or bookings.
        const existingRequest = await tx.joinRequest.findUnique({
          where: {
            biteId_userId: {
              biteId,
              userId,
            },
          },
          include: {
            booking: true,
            reservation: true,
          },
        });

        if (existingRequest) {
          throw new ConflictException(
            existingRequest.booking
              ? 'You have already booked this Bite'
              : 'You already have a join request for this Bite',
          );
        }

        // Count confirmed guests.
        const bookings = await tx.booking.aggregate({
          where: {
            biteId,
            status: BookingStatus.CONFIRMED,
          },
          _sum: {
            guestCount: true,
          },
        });

        const bookedGuests = bookings._sum.guestCount ?? 0;

        // Count active, unexpired reservations from paid bookings.
        const reservations =
          await tx.capacityReservation.aggregate({
            where: {
              biteId,
              status: CapacityReservationStatus.ACTIVE,
              expiresAt: { gt: now },
            },
            _sum: {
              guestCount: true,
            },
          });

        const reservedGuests =
          reservations._sum.guestCount ?? 0;

        const availableSlots =
          bite.maxParticipants -
          bookedGuests -
          reservedGuests;

        if (guestCount > availableSlots) {
          throw new BadRequestException(
            'Not enough available spots for this Bite',
          );
        }

        // Create an automatically approved JoinRequest.
        const joinRequest = await tx.joinRequest.create({
          data: {
            biteId,
            userId,
            guestCount,
            status: JoinRequestStatus.APPROVED,
          },
        });

        // Create confirmed booking immediately.
        const booking = await tx.booking.create({
          data: {
            biteId,
            userId,
            joinRequestId: joinRequest.id,
            guestCount,
            status: BookingStatus.CONFIRMED,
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
                price: true,
                currency: true,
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

        // Mark Bite full if capacity is reached.
        if (bookedGuests + guestCount >= bite.maxParticipants) {
          await tx.bite.update({
            where: { id: biteId },
            data: {
              status: BiteStatus.FULL,
            },
          });
        }

        return {
          booking,
          joinRequestId: joinRequest.id,
          guestCount,
          amountPaid: 0,
          currency: bite.currency,
        };
      },
      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.Serializable,
      },
    );
  }

  // =====================================================
  // SAVE RAZORPAY ORDER ID
  // =====================================================

  async updateGatewayOrderId(
    paymentId: string,
    gatewayOrderId: string,
  ) {
    return this.prisma.payment.update({
      where: {
        id: paymentId,
      },
      data: {
        gatewayOrderId,
      },
    });
  }

  // =====================================================
  // FIND PAYMENT FOR VERIFICATION
  // =====================================================

  async findPaymentForVerification(
    gatewayOrderId: string,
    userId: string,
  ) {
    const payment = await this.prisma.payment.findFirst({
      where: {
        gatewayOrderId,
        userId,
        provider: PaymentProvider.RAZORPAY,
        purpose: PaymentPurpose.JOIN_FEE,
      },
      include: {
        user: true,
        bite: true,
        joinRequest: {
          include: {
            reservation: true,
            booking: true,
          },
        },
      },
    });

    if (!payment) {
      throw new NotFoundException(
        'Payment order not found',
      );
    }

    return payment;
  }

  // =====================================================
  // UPDATE PAYMENT STATUS
  // =====================================================

  async markPaymentFailed(paymentId: string) {
    return this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { id: paymentId },
      });

      if (!payment) {
        throw new NotFoundException('Payment not found');
      }

      // Never overwrite a successful payment.
      if (payment.status === PaymentStatus.SUCCESS) {
        return payment;
      }

      const updatedPayment = await tx.payment.update({
        where: { id: paymentId },
        data: {
          status: PaymentStatus.FAILED,
        },
      });

      if (payment.joinRequestId) {
        await tx.capacityReservation.updateMany({
          where: {
            joinRequestId: payment.joinRequestId,
            status: CapacityReservationStatus.ACTIVE,
          },
          data: {
            status: CapacityReservationStatus.RELEASED,
          },
        });

        await tx.joinRequest.updateMany({
          where: {
            id: payment.joinRequestId,
            status: JoinRequestStatus.PENDING,
          },
          data: {
            status: JoinRequestStatus.CANCELLED,
          },
        });
      }

      return updatedPayment;
    });
  }


  // =====================================================
  // COMPLETE PAYMENT AND CREATE BOOKING
  // =====================================================

  
async completePayment(input: {
  paymentId: string;
  gatewayPaymentId: string;
  gatewaySignature: string;
}) {
  return this.prisma.$transaction(
    async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { id: input.paymentId },
        include: {
          booking: {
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
          },
          joinRequest: {
            include: {
              reservation: true,
            },
          },
        },
      });

      if (!payment) {
        throw new NotFoundException('Payment not found');
      }

      // Prevent duplicate booking creation.
      if (payment.status === PaymentStatus.SUCCESS) {
        if (
          payment.gatewayPaymentId !== input.gatewayPaymentId
        ) {
          throw new ConflictException(
            'Payment has already been completed',
          );
        }

        return {
          payment,
          booking: payment.booking,
          alreadyCompleted: true,
        };
      }

      if (payment.status !== PaymentStatus.PENDING) {
        throw new ConflictException(
          'Payment is no longer pending',
        );
      }

      if (!payment.joinRequest) {
        throw new BadRequestException(
          'Associated join request not found',
        );
      }

      const joinRequest = payment.joinRequest;
      const reservation = joinRequest.reservation;

      if (joinRequest.status !== JoinRequestStatus.PENDING) {
        throw new ConflictException(
          'This join request is no longer pending',
        );
      }

      if (
        !reservation ||
        reservation.status !== CapacityReservationStatus.ACTIVE ||
        reservation.expiresAt <= new Date()
      ) {
        throw new ConflictException(
          'Capacity reservation expired. Payment requires reconciliation.',
        );
      }

      if (!payment.biteId) {
        throw new BadRequestException(
          'Payment is not associated with a Bite',
        );
      }

      const bite = await tx.bite.findUnique({
        where: { id: payment.biteId },
      });

      if (
        !bite ||
        !bite.isPublic ||
        bite.status !== BiteStatus.PUBLISHED ||
        bite.startDate <= new Date()
      ) {
        throw new ConflictException(
          'This Bite is no longer available. Payment requires reconciliation.',
        );
      }

      // Recheck confirmed capacity.
      const bookingAggregate = await tx.booking.aggregate({
        where: {
          biteId: bite.id,
          status: BookingStatus.CONFIRMED,
        },
        _sum: {
          guestCount: true,
        },
      });

      const bookedGuests =
        bookingAggregate._sum.guestCount ?? 0;

      if (
        bookedGuests + reservation.guestCount >
        bite.maxParticipants
      ) {
        throw new ConflictException(
          'Bite capacity has been reached. Payment requires reconciliation.',
        );
      }

      // Create booking with Bite and User relations.
      const booking = await tx.booking.create({
        data: {
          biteId: bite.id,
          userId: payment.userId,
          joinRequestId: joinRequest.id,
          guestCount: reservation.guestCount,
          status: BookingStatus.CONFIRMED,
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

      // Approve join request.
      await tx.joinRequest.update({
        where: { id: joinRequest.id },
        data: {
          status: JoinRequestStatus.APPROVED,
        },
      });

      // Convert reserved capacity into confirmed capacity.
      await tx.capacityReservation.update({
        where: {
          joinRequestId: joinRequest.id,
        },
        data: {
          status: CapacityReservationStatus.CONVERTED,
        },
      });

      // Mark payment successful.
      const updatedPayment = await tx.payment.update({
        where: { id: payment.id },
        data: {
          bookingId: booking.id,
          gatewayPaymentId: input.gatewayPaymentId,
          gatewaySignature: input.gatewaySignature,
          status: PaymentStatus.SUCCESS,
          paidAt: new Date(),
        },
      });

      // Mark Bite full if capacity is reached.
      if (
        bookedGuests + reservation.guestCount >=
        bite.maxParticipants
      ) {
        await tx.bite.update({
          where: { id: bite.id },
          data: {
            status: BiteStatus.FULL,
          },
        });
      }

      return {
        payment: updatedPayment,
        booking,
        alreadyCompleted: false,
      };
    },
    {
      isolationLevel:
        Prisma.TransactionIsolationLevel.Serializable,
    },
  );
}

  async getBitePricing(biteId: string) {
    const bite = await this.prisma.bite.findUnique({
      where: { id: biteId },
      select: {
        price: true,
        currency: true,
      },
    });

    if (!bite) {
      throw new NotFoundException('Bite not found');
    }

    return bite;
  }

}
