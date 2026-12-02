
import {
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';

import { Resend } from 'resend';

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
// Email Masking
// ==============================

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');

  if (!local || !domain) {
    return 'invalid-email';
  }

  return `${local.charAt(0)}***@${domain}`;
}

// ==============================
// Email Service
// ==============================

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);

  private readonly resend: Resend;
  private readonly from: string;

  constructor() {
    const apiKey = process.env.RESEND_API_KEY;
    this.from = process.env.EMAIL_FROM || '';

    if (!apiKey || !this.from) {
      this.logger.error(
        'RESEND_API_KEY or EMAIL_FROM environment variable is missing',
      );

      throw new Error('Resend environment variables are missing');
    }

    this.resend = new Resend(apiKey);

    this.logger.log('Resend email service initialized successfully');
    this.logger.log(`Email sender configured: ${this.from}`);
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
    const recipient = maskEmail(options.to);

    this.logger.log(
      `Preparing email | To: ${recipient} | Subject: ${options.subject}`,
    );

    try {
      this.logger.log('Sending email request to Resend...');

      const { data, error } = await this.resend.emails.send({
        from: this.from,
        to: options.to,
        subject: options.subject,
        html: options.html,
        text: options.text,
      });

      // Resend API error
      if (error) {
        this.logger.error(
          `Resend rejected email | To: ${recipient} | Error: ${error.message}`,
        );

        throw new Error(error.message);
      }

      // Successful API response
      this.logger.log(
        `Resend accepted email | To: ${recipient} | Email ID: ${data?.id}`,
      );

      return {
        success: true,
        messageId: data?.id,
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : String(error);

      const errorStack =
        error instanceof Error
          ? error.stack
          : undefined;

      this.logger.error(
        `Email sending failed | To: ${recipient} | Error: ${errorMessage}`,
        errorStack,
      );

      throw new InternalServerErrorException(
        'Unable to send email. Please try again later.',
      );
    }
  }

  // ==============================
  // Password Reset OTP Email
  // ==============================

  async sendPasswordResetOtp(
    to: string,
    otp: string,
  ) {
    this.logger.log(
      `Password reset email requested for ${maskEmail(to)}`,
    );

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
          <h2>Reset your BYOBite password</h2>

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
      this.logger.log(
        `Booking confirmation requested | Booking ID: ${details.bookingId}`,
      );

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

      await this.sendEmail({
        to: details.to,

        subject: 'Your Bite is confirmed! | BYOBite',

        text: `
Hi ${details.userName},

Your booking has been confirmed!

Bite: ${details.biteTitle}
Booking ID: ${details.bookingId}
Number of guests: ${details.guestCount}
Start: ${startDate}
End: ${endDate}
Location: ${details.location}

We look forward to seeing you there!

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
            <div style="text-align: center; margin-bottom: 28px;">
              <h1 style="color: #16a36a; font-size: 32px;">
                BYOBite
              </h1>

              <p style="
                font-size: 12px;
                color: #888;
                letter-spacing: 2px;
              ">
                BRING PEOPLE TOGETHER
              </p>
            </div>

            <div style="text-align: center;">
              <h2>Your Bite is confirmed! 🎉</h2>

              <p style="color: #666; line-height: 1.7;">
                Hi ${userName}, your booking is confirmed!
                Get ready to meet new people and share a great experience.
              </p>
            </div>

            <div style="
              background: #f5f8f6;
              border-radius: 12px;
              padding: 24px;
              margin-top: 24px;
            ">
              <h3>Your Booking Details</h3>

              <p><strong>Bite:</strong> ${biteTitle}</p>
              <p><strong>Booking ID:</strong> ${bookingId}</p>
              <p><strong>Number of guests:</strong> ${details.guestCount}</p>
              <p><strong>Start:</strong> ${startDate}</p>
              <p><strong>End:</strong> ${endDate}</p>
              <p><strong>Location:</strong> ${location}</p>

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

            <div style="
              margin-top: 28px;
              text-align: center;
              color: #666;
              line-height: 1.7;
            ">
              <p>We look forward to seeing you there!</p>

              <p><strong>The BYOBite Team</strong></p>

              <p style="font-size: 12px; color: #999;">
                Discover places. Meet people. Share a bite.
              </p>
            </div>
          </div>
        `,
      });

      this.logger.log(
        `Booking confirmation email processed | Booking ID: ${details.bookingId}`,
      );

      return true;
    } catch (error) {
      this.logger.error(
        `Booking confirmation failed | Booking ID: ${details.bookingId}`,
        error instanceof Error
          ? error.stack
          : String(error),
      );

      return false;
    }
  }
}
