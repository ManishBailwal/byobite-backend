
import {
  Body,
  Controller,
  Param,
  Post,
  Req,
  BadRequestException,
} from '@nestjs/common';

import type { Request } from 'express';

import { PaymentsService } from './payments.service.js';

import type { UserRole } from '../generated/prisma/client.js';

interface AuthenticatedRequest extends Request {
  user: {
    sub: string;
    role: UserRole;
  };
}

@Controller('payments')
export class PaymentsController {
  constructor(
    private readonly paymentsService: PaymentsService,
  ) {}

  // =====================================================
  // CREATE RAZORPAY ORDER
  // POST /payments/orders
  // =====================================================

  @Post('orders')
  async createOrder(
    @Req() req: AuthenticatedRequest,
    @Body()
    body: {
      biteId: string;
      guestCount: number;
    },
  ) {
    if (
      typeof body?.biteId !== 'string' ||
      !body.biteId.trim()
    ) {
      throw new BadRequestException(
        'Bite ID is required',
      );
    }

    if (
      !Number.isInteger(body.guestCount) ||
      body.guestCount < 1
    ) {
      throw new BadRequestException(
        'Guest count must be a positive integer',
      );
    }

    return this.paymentsService.createOrder(
      body.biteId,
      req.user.sub,
      body.guestCount,
      req.user.role,
    );
  }

  // =====================================================
  // VERIFY RAZORPAY PAYMENT
  // POST /payments/verify
  // =====================================================

  @Post('verify')
  async verifyPayment(
    @Req() req: AuthenticatedRequest,
    @Body()
    body: {
      razorpay_payment_id: string;
      razorpay_order_id: string;
      razorpay_signature: string;
    },
  ) {
    if (
      !body?.razorpay_payment_id ||
      !body?.razorpay_order_id ||
      !body?.razorpay_signature
    ) {
      throw new BadRequestException(
        'Payment verification details are required',
      );
    }

    return this.paymentsService.verifyPayment(
      req.user.sub,
      body,
      req.user.role,
    );
  }

  // =====================================================
  // RECORD PAYMENT FAILURE
  // POST /payments/:orderId/failure
  // =====================================================

  @Post(':orderId/failure')
  async paymentFailed(
    @Req() req: AuthenticatedRequest,
    @Param('orderId') orderId: string,
  ) {
    if (!orderId) {
      throw new BadRequestException(
        'Razorpay order ID is required',
      );
    }

    return this.paymentsService.handlePaymentFailure(
      req.user.sub,
      orderId,
    );
  }
}
