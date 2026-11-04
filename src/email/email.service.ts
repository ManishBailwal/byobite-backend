
import {
  Injectable,
  InternalServerErrorException,
  Logger,
  OnModuleInit,
} from '@nestjs/common';

import nodemailer, { type Transporter } from 'nodemailer';

// ==============================
// Booking Email Details
// ==============================

export interface BookingConfirmationDetails {
  to: string;
  userName: string;
  biteTitle: string;
  bookingId: string;
  guestCount: number;
  startDate: Date | string;
  endDate: Date | string;
  location: string;
}

// ==============================
// HTML Escaping
// ==============================

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#039;',
    };

    return entities[char];
  });
}

// ==============================
// Email Service
// ==============================

@Injectable()
export class EmailService implements OnModuleInit {
  private readonly logger = new Logger(EmailService.name);

  private transporter: Transporter;

  constructor() {
    const host = process.env.SMTP_HOST;
    const port = Number(process.env.SMTP_PORT);
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;

    if (!host || !port || !user || !pass) {
      throw new Error('Email SMTP environment variables are missing');
    }

    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure: process.env.SMTP_SECURE === 'true',
      auth: {
        user,
        pass,
      },
    });
  }

  // ==============================
  // SMTP Connection Verification
  // ==============================

  async onModuleInit() {
    try {
      await this.transporter.verify();

      this.logger.log(
        'Email SMTP connection verified successfully',
      );
    } catch (error) {
      this.logger.error(
        'Email SMTP connection verification failed',
        error instanceof Error ? error.stack : String(error),
      );

      // Do not prevent the entire API from starting
      // if email is temporarily unavailable.
    }
  }

  // ==============================
  // Generic Email Sender
  // ==============================

  async sendEmail(options: {
    to: string;
    subject: string;
    html: string;
    text?: string;
  }) {
    try {
      const result = await this.transporter.sendMail({
        from: {
          name: 'BYOBite',
          address: process.env.SMTP_FROM!,
        },
        to: options.to,
        subject: options.subject,
        html: options.html,
        text: options.text,
      });

      this.logger.log(
        `Email sent successfully: ${result.messageId}`,
      );

      return {
        success: true,
        messageId: result.messageId,
      };
    } catch (error) {
      this.logger.error(
        'Failed to send email',
        error instanceof Error ? error.stack : String(error),
      );

      throw new InternalServerErrorException(
        'Unable to send email. Please try again later.',
      );
    }
  }

  // ==============================
  // Password Reset OTP Email
  // ==============================

  async sendPasswordResetOtp(to: string, otp: string) {
    return this.sendEmail({
      to,
      subject: 'Your BYOBite password reset code',

      text: `
Your BYOBite password reset code is ${otp}.

It expires in 10 minutes.

If you did not request this, ignore this email.
      `,

      html: `
        <div style="
          font-family: Arial, sans-serif;
          max-width: 520px;
          margin: 0 auto;
          padding: 32px 20px;
          color: #222;
        ">
          <h2 style="margin-bottom: 8px;">
            Reset your BYOBite password
          </h2>

          <p>
            Use the verification code below to reset your password.
          </p>

          <div style="
            font-size: 32px;
            font-weight: bold;
            letter-spacing: 8px;
            padding: 24px;
            background: #f5f5f5;
            text-align: center;
            border-radius: 10px;
          ">
            ${escapeHtml(otp)}
          </div>

          <p>
            This code expires in <strong>10 minutes</strong>.
          </p>

          <p style="color: #777; font-size: 13px;">
            If you did not request a password reset,
            you can safely ignore this email.
          </p>

          <p style="margin-top: 28px;">
            The BYOBite Team
          </p>
        </div>
      `,
    });
  }

  // ==============================
  // Booking Confirmation Email
  // ==============================

  async sendBookingConfirmation(
    details: BookingConfirmationDetails,
  ): Promise<boolean> {
    try {
      const userName = escapeHtml(details.userName);
      const biteTitle = escapeHtml(details.biteTitle);
      const bookingId = escapeHtml(details.bookingId);
      const location = escapeHtml(details.location);

      const startDate = new Date(
        details.startDate,
      ).toLocaleString('en-IN', {
        dateStyle: 'long',
        timeStyle: 'short',
      });

      const endDate = new Date(
        details.endDate,
      ).toLocaleString('en-IN', {
        dateStyle: 'long',
        timeStyle: 'short',
      });

      const subject = `Your Bite is confirmed! | BYOBite`;

      await this.sendEmail({
        to: details.to,
        subject,

        text: `
Hi ${details.userName},

Your booking has been confirmed!

Here are your booking details:

Bite: ${details.biteTitle}
Booking ID: ${details.bookingId}
Number of guests: ${details.guestCount}
Start: ${startDate}
End: ${endDate}
Location: ${details.location}

We look forward to seeing you there!

Bring People Together.

The BYOBite Team
        `,

        html: `
          <div style="
            font-family: Arial, sans-serif;
            max-width: 560px;
            margin: 0 auto;
            padding: 32px 20px;
            color: #222;
          ">

            <!-- Brand Header -->

            <div style="
              text-align: center;
              margin-bottom: 28px;
            ">
              <h1 style="
                color: #16a36a;
                margin-bottom: 4px;
                font-size: 32px;
              ">
                BYOBite
              </h1>

              <p style="
                font-size: 12px;
                color: #888;
                letter-spacing: 2px;
                margin-top: 0;
              ">
                BRING PEOPLE TOGETHER
              </p>
            </div>

            <!-- Confirmation Message -->

            <div style="text-align: center;">
              <h2 style="
                font-size: 25px;
                margin-bottom: 12px;
              ">
                Your Bite is confirmed! 🎉
              </h2>

              <p style="
                color: #666;
                line-height: 1.7;
              ">
                Hi ${userName},
                your booking is confirmed!
                Get ready to meet new people and
                share a great experience.
              </p>
            </div>

            <!-- Booking Details -->

            <div style="
              background: #f5f8f6;
              border-radius: 12px;
              padding: 24px;
              margin-top: 24px;
            ">

              <h3 style="
                margin-top: 0;
                margin-bottom: 20px;
              ">
                Your Booking Details
              </h3>

              <p>
                <strong>Bite:</strong>
                ${biteTitle}
              </p>

              <p>
                <strong>Booking ID:</strong>
                ${bookingId}
              </p>

              <p>
                <strong>Number of guests:</strong>
                ${details.guestCount}
              </p>

              <p>
                <strong>Start:</strong>
                ${startDate}
              </p>

              <p>
                <strong>End:</strong>
                ${endDate}
              </p>

              <p>
                <strong>Location:</strong>
                ${location}
              </p>

              <div style="
                background: #e4f7eb;
                color: #16834b;
                padding: 12px;
                border-radius: 8px;
                text-align: center;
                font-weight: bold;
                margin-top: 20px;
              ">
                ✓ Booking Confirmed
              </div>

            </div>

            <!-- Footer -->

            <div style="
              margin-top: 28px;
              text-align: center;
              color: #666;
              line-height: 1.7;
            ">
              <p>
                We look forward to seeing you there!
              </p>

              <p style="
                margin-top: 24px;
                color: #222;
              ">
                <strong>The BYOBite Team</strong>
              </p>

              <p style="
                font-size: 12px;
                color: #999;
                margin-top: 24px;
              ">
                Discover places. Meet people. Share a bite.
              </p>
            </div>

          </div>
        `,
      });

      this.logger.log(
        `Booking confirmation email sent for booking ${details.bookingId}`,
      );

      return true;
    } catch (error) {
      this.logger.error(
        `Booking confirmation email failed for booking ${details.bookingId}`,
        error instanceof Error ? error.stack : String(error),
      );

      // Email failure must never invalidate a successful booking.
      return false;
    }
  }
}
