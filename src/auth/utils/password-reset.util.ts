
import {
  createHmac,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';

const OTP_EXPIRY_MINUTES = 10;

export function generatePasswordResetOtp(): string {
  return randomInt(100000, 1000000).toString();
}

export function hashPasswordResetOtp(otp: string): string {
  const secret = process.env.PASSWORD_RESET_OTP_SECRET;

  if (!secret) {
    throw new Error('PASSWORD_RESET_OTP_SECRET is not configured');
  }

  return createHmac('sha256', secret)
    .update(otp)
    .digest('hex');
}

export function verifyPasswordResetOtp(
  otp: string,
  storedHash: string,
): boolean {
  const suppliedHash = hashPasswordResetOtp(otp);

  const suppliedBuffer = Buffer.from(suppliedHash, 'hex');
  const storedBuffer = Buffer.from(storedHash, 'hex');

  if (
    suppliedBuffer.length !== storedBuffer.length ||
    storedBuffer.length === 0
  ) {
    return false;
  }

  return timingSafeEqual(suppliedBuffer, storedBuffer);
}

export function getPasswordResetOtpExpiry(): Date {
  return new Date(
    Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000,
  );
}
