import {
  Injectable,
  UnauthorizedException,
  InternalServerErrorException,
} from '@nestjs/common';
import { JwtService, type JwtSignOptions } from '@nestjs/jwt';
import {
  randomBytes,
  randomUUID,
  createHash,
} from 'node:crypto';
import * as bcrypt from 'bcrypt';

import {
  generatePasswordResetOtp,
  hashPasswordResetOtp,
  getPasswordResetOtpExpiry,
} from './utils/password-reset.util.js';

import { BadRequestException } from '@nestjs/common';

import { VerifyResetOtpDto } from './dto/verify-reset-otp.dto.js';
import { ResetPasswordDto } from './dto/reset-password.dto.js';
import { UserActivityLogsService } from '../logs/user-activity-logs/user-activity-logs.service.js';
import { UserActivityAction } from '../generated/prisma/client.js';



import { ForgotPasswordDto } from './dto/forgot-password.dto.js';

import { UsersService } from '../users/users.service.js';
import { AuthRepository } from './auth.repository.js';
import { SignupDto } from './dto/signup.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { EmailService } from '../email/email.service.js';

@Injectable()
export class AuthService {
 constructor(
  private readonly jwtService: JwtService,
  private readonly usersService: UsersService,
  private readonly authRepository: AuthRepository,
  private readonly emailService: EmailService,
  private readonly userActivityLogsService: UserActivityLogsService,
) {}

  private hashToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  private getRefreshExpiry() {
    const refreshDays = Number(
      process.env.JWT_REFRESH_TTL_DAYS ?? 30,
    );

    if (!Number.isInteger(refreshDays) || refreshDays <= 0) {
      throw new Error('Invalid JWT_REFRESH_TTL_DAYS configuration');
    }

    return new Date(
      Date.now() + refreshDays * 24 * 60 * 60 * 1000,
    );
  }

private async createAccessToken(user: {
  id: string;
  email: string;
  role: string;
  tokenVersion: number;
}) {
  const secret = process.env.JWT_ACCESS_SECRET;

  if (!secret) {
    throw new InternalServerErrorException(
      'Authentication is not configured',
    );
  }

  const expiresIn = (
    process.env.JWT_ACCESS_TTL ?? '15m'
  ) as JwtSignOptions['expiresIn'];

  return this.jwtService.signAsync(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
      tokenVersion: user.tokenVersion,
    },
    {
      secret,
      expiresIn,
    },
  );
}

  private getSafeUser(user: any) {
    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      profileImage: user.profileImage,
      bio: user.bio,
      role: user.role,
      isEmailVerified: user.isEmailVerified,
      isPhoneVerified: user.isPhoneVerified,
      ageVerifiedAt: user.ageVerifiedAt,
      createdAt: user.createdAt,
    };
  }

  // -------------------- SIGNUP --------------------

 async signup(dto: SignupDto) {
  const passwordHash = await bcrypt.hash(dto.password, 12);

  const user = await this.usersService.createUser({
    fullName: dto.fullName,
    email: dto.email,
    phone: dto.phone,
    passwordHash,
  });

  const tokens = await this.issueTokens(user);

  await this.userActivityLogsService.createLog({
    actorId: user.id,
    actorRole: user.role,
    action: UserActivityAction.CREATE,
    entityType: 'User',
    entityId: user.id,
    description: 'User account created',
  });

  return tokens;
}

  // -------------------- LOGIN --------------------

 
async login(dto: LoginDto) {
  const user = await this.authRepository.findUserByEmail(dto.email);

  if (!user || !user.passwordHash || !user.isActive) {
    throw new UnauthorizedException('Invalid email or password');
  }

  const passwordMatches = await bcrypt.compare(
    dto.password,
    user.passwordHash,
  );

  if (!passwordMatches) {
    throw new UnauthorizedException('Invalid email or password');
  }

  const tokens = await this.issueTokens(user);

  await this.userActivityLogsService.logLogin(
    user.id,
    user.role,
  );

  return tokens;
}


  // -------------------- INITIAL TOKEN ISSUANCE --------------------

  private async issueTokens(user: any) {
    const accessToken = await this.createAccessToken(user);

    const refreshToken = randomBytes(48).toString('base64url');

    await this.authRepository.createRefreshToken({
      userId: user.id,
      tokenHash: this.hashToken(refreshToken),
      tokenFamilyId: randomUUID(),
      expiresAt: this.getRefreshExpiry(),
    });

    return {
      accessToken,
      refreshToken,
      user: this.getSafeUser(user),
    };
  }

  // -------------------- REFRESH TOKEN ROTATION --------------------

  async refresh(refreshToken: string) {
    const newRefreshToken = randomBytes(48).toString('base64url');

    const user = await this.authRepository.findRefreshToken(
      this.hashToken(refreshToken),
    );

    if (!user) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // Prepare the access token before rotating the existing token.
    const account = await this.authRepository.findUserById(user.userId);

if (!account || !account.isActive) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const accessToken = await this.createAccessToken(account);

    const result = await this.authRepository.rotateRefreshToken({
      tokenHash: this.hashToken(refreshToken),
      newTokenHash: this.hashToken(newRefreshToken),
      expiresAt: this.getRefreshExpiry(),
    });

    if (result.status !== 'ROTATED') {
  if (result.status === 'REUSED') {
    throw new UnauthorizedException(
      'Refresh token reuse detected. Please log in again.',
    );
  }

  if (result.status === 'SUSPENDED') {
    throw new UnauthorizedException(
      'Your account has been suspended.',
    );
  }

  throw new UnauthorizedException(
    'Refresh token is invalid, expired, or revoked.',
  );
}

    return {
      accessToken,
      refreshToken: newRefreshToken,
      user: this.getSafeUser(account),
    };
  }

  // -------------------- LOGOUT --------------------


async logout(refreshToken: string) {
  const tokenHash = this.hashToken(refreshToken);

  // Find the session before revoking it.
  const session = await this.authRepository.findRefreshToken(tokenHash);

  const result = await this.authRepository.revokeRefreshToken(tokenHash);

  // Record logout only when an active session was successfully revoked.
  if (session && result.count === 1) {
    const user = await this.authRepository.findUserById(session.userId);

    if (user) {
      await this.userActivityLogsService.logLogout(
        user.id,
        user.role,
      );
    }
  }

  return {
    message: 'Logged out successfully',
  };
}


  // -------------------- FORGOT PASSWORD --------------------

async forgotPassword(dto: ForgotPasswordDto) {
  const email = dto.email.toLowerCase().trim();

  const genericResponse = {
    message:
      'If an account exists with this email, a password reset code will be sent.',
  };

  const user = await this.authRepository.findUserByEmail(email);

  // Do not reveal whether an account exists.
  if (!user) {
    return genericResponse;
  }

  const existingReset =
    await this.authRepository.findLatestPasswordReset(user.id);

  const cooldownSeconds = Number(
    process.env.PASSWORD_RESET_RESEND_COOLDOWN_SECONDS ?? 60,
  );

  if (
    !Number.isInteger(cooldownSeconds) ||
    cooldownSeconds < 1
  ) {
    throw new InternalServerErrorException(
      'Invalid password reset cooldown configuration',
    );
  }

  if (existingReset) {
    const elapsedSeconds =
      (Date.now() - existingReset.lastSentAt.getTime()) / 1000;

    if (elapsedSeconds < cooldownSeconds) {
      return genericResponse;
    }
  }

  const otp = generatePasswordResetOtp();
  const otpHash = hashPasswordResetOtp(otp);

  await this.authRepository.invalidatePasswordResets(user.id);

  await this.authRepository.createPasswordReset({
    userId: user.id,
    otpHash,
    expiresAt: getPasswordResetOtpExpiry(),
  });

  await this.emailService.sendPasswordResetOtp(user.email, otp);

  return genericResponse;
}


  // -------------------- VERIFY PASSWORD RESET OTP --------------------

  async verifyResetOtp(dto: VerifyResetOtpDto) {
    const email = dto.email.toLowerCase().trim();

    const user = await this.authRepository.findUserByEmail(email);

    if (!user) {
      throw new BadRequestException('Invalid or expired verification code');
    }

    const resetToken = randomBytes(32).toString('base64url');

    const result = await this.authRepository.verifyPasswordResetOtp({
      userId: user.id,
      otpHash: hashPasswordResetOtp(dto.otp),
      resetTokenHash: this.hashToken(resetToken),
      resetTokenExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });

    if (result.status !== 'VERIFIED') {
      throw new BadRequestException(
        'Invalid, expired, or already used verification code',
      );
    }

    return {
      message: 'OTP verified successfully',
      resetToken,
    };
  }


  // -------------------- RESET PASSWORD --------------------

  async resetPassword(dto: ResetPasswordDto) {
    if (Buffer.byteLength(dto.newPassword, 'utf8') > 72) {
      throw new BadRequestException(
        'Password must not exceed 72 bytes',
      );
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, 12);

    const result = await this.authRepository.resetPassword({
      resetTokenHash: this.hashToken(dto.resetToken),
      passwordHash,
    });

    if (result.status !== 'RESET') {
      throw new BadRequestException(
        'Invalid or expired password reset token',
      );
    }

    return {
      message: 'Password reset successfully. Please log in again.',
    };
  }



  
}