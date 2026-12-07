
import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';

import Razorpay from 'razorpay';
import {
  createHmac,
  timingSafeEqual,
} from 'node:crypto';

import { PaymentsRepository } from './payments.repository.js';
import { UserActivityLogsService } from '../logs/user-activity-logs/user-activity-logs.service.js';
import type { UserRole } from '../generated/prisma/client.js';
import { EmailService } from '../email/email.service.js';

interface RazorpayVerificationPayload {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

@Injectable()
export class PaymentsService {
 private readonly logger = new Logger(PaymentsService.name);

private readonly testRazorpay: Razorpay;
private readonly liveRazorpay: Razorpay;

private readonly testKeyId: string;
private readonly testKeySecret: string;

private readonly liveKeyId: string;
private readonly liveKeySecret: string;

  constructor(
    private readonly paymentsRepository: PaymentsRepository,
    private readonly userActivityLogsService: UserActivityLogsService,
    private readonly emailService: EmailService,
  ) {
    // Test credentials
this.testKeyId = process.env.RAZORPAY_KEY_ID ?? '';
this.testKeySecret = process.env.RAZORPAY_KEY_SECRET ?? '';

// Live credentials
this.liveKeyId = process.env.RAZORPAY_LIVE_KEY_ID ?? '';
this.liveKeySecret = process.env.RAZORPAY_LIVE_KEY_SECRET ?? '';

if (
  !this.testKeyId ||
  !this.testKeySecret ||
  !this.liveKeyId ||
  !this.liveKeySecret
) {
  throw new Error(
    'Both Razorpay Test and Live credentials must be configured',
  );
}

// Initialize Test Razorpay client
this.testRazorpay = new Razorpay({
  key_id: this.testKeyId,
  key_secret: this.testKeySecret,
});

// Initialize Live Razorpay client
this.liveRazorpay = new Razorpay({
  key_id: this.liveKeyId,
  key_secret: this.liveKeySecret,
});

  }

private getRazorpayClient(isTestAccount: boolean): Razorpay {
  return isTestAccount ? this.testRazorpay : this.liveRazorpay;
}

private getRazorpayKeyId(isTestAccount: boolean): string {
  return isTestAccount ? this.testKeyId : this.liveKeyId;
}

private getRazorpayKeySecret(isTestAccount: boolean): string {
  return isTestAccount ? this.testKeySecret : this.liveKeySecret;
}
  // =====================================================

  private async sendBookingConfirmationEmail(booking: {
    id: string;
    guestCount: number;
    bite: {
      title: string;
      startDate: Date;
      endDate: Date | null;
      city: string | null;
      venueName: string | null;
    };
    user: {
      fullName: string | null;
      email: string | null;
    };
  }): Promise<void> {
    if (!booking.user.email) {
      this.logger.warn(
        `Booking confirmation skipped: no email for booking ${booking.id}`,
      );
      return;
    }

    try {
      const sent = await this.emailService.sendBookingConfirmation({
        to: booking.user.email,
        userName: booking.user.fullName ?? 'there',
        biteTitle: booking.bite.title,
        bookingId: booking.id,
        guestCount: booking.guestCount,
        startDate: booking.bite.startDate,
     endDate: booking.bite.endDate ?? booking.bite.startDate,
        location:
          [booking.bite.venueName, booking.bite.city]
            .filter(Boolean)
            .join(', ') || 'Location to be announced',
      });

      if (sent) {
        this.logger.log(
          `Booking confirmation email sent for booking ${booking.id}`,
        );
      } else {
        this.logger.warn(
          `Booking confirmation email failed for booking ${booking.id}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Booking confirmation email error for booking ${booking.id}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  // =====================================================
  // LOG RAZORPAY ERRORS
  // =====================================================

  private logGatewayError(
    message: string,
    error: unknown,
  ): void {
    if (error instanceof Error) {
      const gatewayError = error as Error & {
        statusCode?: number;
        error?: Record<string, unknown>;
      };

      this.logger.error(
        `${message}\n${JSON.stringify(
          {
            message: gatewayError.message,
            statusCode: gatewayError.statusCode,
            error: gatewayError.error,
            stack: gatewayError.stack,
          },
          null,
          2,
        )}`,
      );

      return;
    }

    this.logger.error(
      `${message}\n${JSON.stringify(error, null, 2)}`,
    );
  }

  // =====================================================
  // CREATE RAZORPAY ORDER
  // =====================================================

  async createOrder(
    biteId: string,
    userId: string,
    guestCount: number,
    actorRole: UserRole,
  ) {
    // Read the actual price from the database.
    const bitePricing =
      await this.paymentsRepository.getBitePricing(biteId);

    // FREE BITE: Confirm booking without Razorpay.
    if (bitePricing.price === 0) {
      const result =
        await this.paymentsRepository.createFreeBooking(
          biteId,
          userId,
          guestCount,
        );

      // Log only after the booking transaction succeeds.
      await this.userActivityLogsService.logCreate(
        userId,
        actorRole,
        'BOOKING',
        result.booking.id,
        `Free Bite booking confirmed: ${result.booking.bite.title}`,
        {
          bookingId: result.booking.id,
          biteId: result.booking.bite.id,
          biteTitle: result.booking.bite.title,
          guestCount: result.guestCount,
          amountPaid: 0,
          currency: result.currency,
          bookingType: 'FREE',
          status: 'CONFIRMED',
        },
      );

      // Send confirmation after the booking has been committed.
      await this.sendBookingConfirmationEmail(result.booking);

      return {
        success: true,
        paymentRequired: false,
        message: 'Free Bite booked successfully',
        booking: result.booking,
        joinRequestId: result.joinRequestId,
        guestCount: result.guestCount,
        amountPaid: 0,
        currency: result.currency,
      };
    }

    if (bitePricing.price < 0) {
      throw new BadRequestException('Invalid Bite price');
    }

    // PAID BITE: Continue with Razorpay.
    const pending =
      await this.paymentsRepository.createPendingPayment(
        biteId,
        userId,
        guestCount,
      );

    try {
      const isTestAccount = pending.user.isTestAccount;

const razorpay = this.getRazorpayClient(isTestAccount);
const keyId = this.getRazorpayKeyId(isTestAccount);

const order = await razorpay.orders.create({
        amount: pending.payment.amount,
        currency: pending.payment.currency,
        receipt: pending.payment.id,
        notes: {
          paymentId: pending.payment.id,
          biteId,
          userId,
          joinRequestId: pending.joinRequestId,
        },
      });

      await this.paymentsRepository.updateGatewayOrderId(
        pending.payment.id,
        order.id,
      );

      return {
        success: true,
        paymentRequired: true,
        paymentId: pending.payment.id,
        order: {
          id: order.id,
          amount: order.amount,
          currency: order.currency,
        },
        customer: {
          name: pending.user.fullName,
          email: pending.user.email,
          contact: pending.user.phone,
        },
        bite: pending.bite,
        guestCount: pending.guestCount,
        reservationExpiresAt: pending.reservationExpiresAt,
       keyId,
      };
    } catch (error) {
      this.logGatewayError(
        'Unable to create or save Razorpay order',
        error,
      );

      try {
        await this.paymentsRepository.markPaymentFailed(
          pending.payment.id,
        );
      } catch (cleanupError) {
        this.logGatewayError(
          'Unable to release payment reservation after order failure',
          cleanupError,
        );
      }

      throw new InternalServerErrorException(
        'Unable to initiate payment. Please try again.',
      );
    }
  }

  // =====================================================
  // VERIFY RAZORPAY SIGNATURE
  // =====================================================
private verifySignature(
  orderId: string,
  paymentId: string,
  signature: string,
  isTestAccount: boolean,
): boolean {
    if (
      typeof signature !== 'string' ||
      !/^[a-f0-9]{64}$/i.test(signature)
    ) {
      return false;
    }

  const expectedSignature = createHmac(
  'sha256',
  this.getRazorpayKeySecret(isTestAccount),
)
      .update(`${orderId}|${paymentId}`)
      .digest();

    const receivedSignature = Buffer.from(
      signature,
      'hex',
    );

    if (
      receivedSignature.length !== expectedSignature.length
    ) {
      return false;
    }

    return timingSafeEqual(
      expectedSignature,
      receivedSignature,
    );
  }

  // =====================================================
  // VERIFY PAYMENT AND CONFIRM BOOKING
  // =====================================================

  async verifyPayment(
    userId: string,
    payload: RazorpayVerificationPayload,
    actorRole: UserRole,
  ) {
    const {
      razorpay_payment_id: paymentId,
      razorpay_order_id: orderId,
      razorpay_signature: signature,
    } = payload;

    if (!paymentId || !orderId || !signature) {
      throw new BadRequestException(
        'Payment verification details are incomplete',
      );
    }

    const payment =
      await this.paymentsRepository.findPaymentForVerification(
        orderId,
        userId,
      );

      const isTestAccount = payment.user.isTestAccount;

const razorpay = this.getRazorpayClient(isTestAccount);

    // Idempotency: do not create another booking
    // for an already completed payment.
    if (payment.status === 'SUCCESS') {
      if (payment.gatewayPaymentId !== paymentId) {
        throw new ConflictException(
          'This order has already been completed with another payment',
        );
      }

      return {
        success: true,
        message: 'Payment already verified',
        booking: payment.joinRequest?.booking ?? null,
      };
    }

    if (payment.status !== 'PENDING') {
      throw new BadRequestException(
        'This payment is no longer pending',
      );
    }

    
 // Verify Razorpay signature.
if (
  !this.verifySignature(
    orderId,
    paymentId,
    signature,
    isTestAccount,
  )
) {
  throw new BadRequestException(
    'Invalid Razorpay payment signature',
  );
}

    // Verify the payment directly with Razorpay.
    let gatewayPayment;

    try {
      gatewayPayment =
        await razorpay.payments.fetch(paymentId);
    } catch (error) {
      this.logGatewayError(
        'Unable to fetch Razorpay payment',
        error,
      );

      throw new InternalServerErrorException(
        'Unable to verify payment with Razorpay. Please retry.',
      );
    }

    // Confirm that the payment belongs to this order
    // and matches the expected amount and currency.
    if (
      gatewayPayment.order_id !== orderId ||
      gatewayPayment.amount !== payment.amount ||
      gatewayPayment.currency !== payment.currency
    ) {
      throw new BadRequestException(
        'Payment details do not match the original order',
      );
    }

    if (gatewayPayment.status !== 'captured') {
      throw new BadRequestException(
        'Payment has not been captured successfully',
      );
    }

    if ((gatewayPayment.amount_refunded ?? 0) > 0) {
      throw new BadRequestException(
        'This payment has a refund recorded and cannot be confirmed as a new booking',
      );
    }

    // Complete payment and create booking atomically.
    // Repository handles the database transaction.
    const result =
      await this.paymentsRepository.completePayment({
        paymentId: payment.id,
        gatewayPaymentId: paymentId,
        gatewaySignature: signature,
      });

    const biteTitle =
      payment.bite?.title ?? `Bite ${payment.biteId}`;

    // Create activity log and send email only for a newly
    // confirmed booking. Verification retries won't resend it.
    if (!result.alreadyCompleted && result.booking) {
      await this.userActivityLogsService.logCreate(
        userId,
        actorRole,
        'BOOKING',
        result.booking.id,
        `Paid Bite booking confirmed: ${biteTitle}`,
        {
          bookingId: result.booking.id,
          biteId: payment.biteId,
          biteTitle,
          guestCount: result.booking.guestCount,
          amountPaid: result.payment.amount,
          currency: result.payment.currency,
          bookingType: 'PAID',
          status: 'CONFIRMED',
          paymentId: result.payment.id,
          gatewayPaymentId: result.payment.gatewayPaymentId,
        },
      );

      // Send confirmation only for a newly confirmed booking.
      await this.sendBookingConfirmationEmail(result.booking);
    }

    return {
      success: true,
      message: result.alreadyCompleted
        ? 'Payment already verified'
        : 'Payment verified and booking confirmed',

      booking: result.booking,

      payment: {
        id: result.payment.id,
        status: result.payment.status,
        amount: result.payment.amount,
        currency: result.payment.currency,
        gatewayPaymentId: result.payment.gatewayPaymentId,
      },
    };
  }

  // =====================================================
  // HANDLE PAYMENT FAILURE
  // =====================================================

  async handlePaymentFailure(
    userId: string,
    orderId: string,
  ) {
    if (!orderId) {
      throw new BadRequestException(
        'Razorpay order ID is required',
      );
    }

    const payment =
      await this.paymentsRepository.findPaymentForVerification(
        orderId,
        userId,
      );

      const razorpay = this.getRazorpayClient(
  payment.user.isTestAccount,
);

    if (payment.status === 'SUCCESS') {
      throw new ConflictException(
        'This payment has already been completed',
      );
    }

    if (payment.status !== 'PENDING') {
      return {
        success: true,
        message: 'Payment is already processed',
        status: payment.status,
      };
    }

    // Never trust the frontend failure callback alone.
    // Check actual payment status with Razorpay.
    let attempts;

    try {
      attempts =
       await razorpay.orders.fetchPayments(orderId);
    } catch (error) {
      this.logGatewayError(
        'Unable to fetch Razorpay order payments',
        error,
      );

      throw new InternalServerErrorException(
        'Unable to confirm payment status with Razorpay',
      );
    }

    const capturedPayment = attempts.items?.find(
      (item) => item.status === 'captured',
    );

    if (capturedPayment) {
      throw new ConflictException(
        'Razorpay reports a captured payment. Please complete payment verification.',
      );
    }

    const failed =
      await this.paymentsRepository.markPaymentFailed(
        payment.id,
      );

    return {
      success: true,
      message: 'Payment failure recorded',
      status: failed.status,
    };
  }
}
