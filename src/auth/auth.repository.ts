
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class AuthRepository {
  constructor(private readonly prisma: PrismaService) {}

  // -------------------- TRANSACTION RETRY --------------------

  private async withTransactionRetry<T>(
    operation: () => Promise<T>,
    maxAttempts = 3,
  ): Promise<T> {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await operation();
      } catch (error: any) {
        const isSerializationConflict =
          error?.code === 'P2034';

        if (!isSerializationConflict || attempt === maxAttempts) {
          throw error;
        }

        await new Promise((resolve) =>
          setTimeout(resolve, 50 * attempt),
        );
      }
    }

    throw new Error('Transaction retry limit reached');
  }

  // -------------------- USER LOOKUPS --------------------

  async findUserByEmail(email: string) {
    return this.prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
    });
  }

  async findUserById(userId: string) {
    return this.prisma.user.findUnique({
      where: { id: userId },
    });
  }

  // -------------------- REFRESH TOKENS --------------------

  async createRefreshToken(data: {
    userId: string;
    tokenHash: string;
    tokenFamilyId: string;
    expiresAt: Date;
  }) {
    return this.prisma.refreshToken.create({ data });
  }

  async findRefreshToken(tokenHash: string) {
    return this.prisma.refreshToken.findUnique({
      where: { tokenHash },
    });
  }

  // Atomically rotate a refresh token with retry handling.
  async rotateRefreshToken(data: {
    tokenHash: string;
    newTokenHash: string;
    expiresAt: Date;
  }) {
    return this.withTransactionRetry(() =>
      this.prisma.$transaction(
        async (tx) => {
          const now = new Date();

          const current = await tx.refreshToken.findUnique({
            where: { tokenHash: data.tokenHash },
          });

          if (!current) {
            return { status: 'INVALID' as const };
          }

          // Detect reuse of a previously rotated token.
          if (current.revokedAt) {
            if (current.replacedById) {
              await tx.refreshToken.updateMany({
                where: {
                  tokenFamilyId: current.tokenFamilyId,
                  revokedAt: null,
                },
                data: { revokedAt: now },
              });

              return { status: 'REUSED' as const };
            }

            return { status: 'REVOKED' as const };
          }

          if (current.expiresAt <= now) {
            return { status: 'EXPIRED' as const };
          }

          // Check account status inside the transaction.
          const account = await tx.user.findUnique({
            where: { id: current.userId },
            select: {
              isActive: true,
            },
          });

          if (!account || !account.isActive) {
            return { status: 'SUSPENDED' as const };
          }

          // Atomically claim the current refresh token.
          const claimed = await tx.refreshToken.updateMany({
            where: {
              id: current.id,
              revokedAt: null,
              expiresAt: { gt: now },
            },
            data: { revokedAt: now },
          });

          if (claimed.count !== 1) {
            const latest = await tx.refreshToken.findUnique({
              where: { id: current.id },
            });

            if (latest?.replacedById) {
              await tx.refreshToken.updateMany({
                where: {
                  tokenFamilyId: current.tokenFamilyId,
                  revokedAt: null,
                },
                data: { revokedAt: now },
              });

              return { status: 'REUSED' as const };
            }

            return { status: 'INVALID' as const };
          }

          const replacement = await tx.refreshToken.create({
            data: {
              userId: current.userId,
              tokenHash: data.newTokenHash,
              tokenFamilyId: current.tokenFamilyId,
              expiresAt: data.expiresAt,
            },
          });

          await tx.refreshToken.update({
            where: { id: current.id },
            data: { replacedById: replacement.id },
          });

          return {
            status: 'ROTATED' as const,
            userId: current.userId,
            tokenFamilyId: current.tokenFamilyId,
          };
        },
        {
          isolationLevel: 'Serializable',
        },
      ),
    );
  }

  // Revoke the current session's refresh token.
  async revokeRefreshToken(tokenHash: string) {
    return this.prisma.refreshToken.updateMany({
      where: {
        tokenHash,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
  }

  // Revoke every active refresh token for a user.
  async revokeAllRefreshTokens(userId: string) {
    return this.prisma.refreshToken.updateMany({
      where: {
        userId,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
  }

  // -------------------- PASSWORD RESET --------------------

  async createPasswordReset(data: {
    userId: string;
    otpHash: string;
    expiresAt: Date;
  }) {
    return this.prisma.passwordReset.create({
      data,
    });
  }

  async findLatestPasswordReset(userId: string) {
    return this.prisma.passwordReset.findFirst({
      where: {
        userId,
        consumedAt: null,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  async incrementPasswordResetAttempts(id: string) {
    return this.prisma.passwordReset.updateMany({
      where: {
        id,
        consumedAt: null,
        verifiedAt: null,
        expiresAt: { gt: new Date() },
        attempts: { lt: 5 },
      },
      data: {
        attempts: { increment: 1 },
      },
    });
  }

  async consumePasswordReset(id: string) {
    return this.prisma.passwordReset.updateMany({
      where: {
        id,
        consumedAt: null,
      },
      data: {
        consumedAt: new Date(),
      },
    });
  }

  async invalidatePasswordResets(userId: string) {
    return this.prisma.passwordReset.updateMany({
      where: {
        userId,
        consumedAt: null,
      },
      data: {
        consumedAt: new Date(),
      },
    });
  }

  // -------------------- VERIFY PASSWORD RESET OTP --------------------

  async verifyPasswordResetOtp(data: {
    userId: string;
    otpHash: string;
    resetTokenHash: string;
    resetTokenExpiresAt: Date;
  }) {
    return this.withTransactionRetry(() =>
      this.prisma.$transaction(
        async (tx) => {
          const now = new Date();

          const reset = await tx.passwordReset.findFirst({
            where: {
              userId: data.userId,
              consumedAt: null,
            },
            orderBy: {
              createdAt: 'desc',
            },
          });

          if (!reset) {
            return { status: 'NOT_FOUND' as const };
          }

          if (reset.verifiedAt) {
            return { status: 'ALREADY_VERIFIED' as const };
          }

          if (reset.expiresAt <= now) {
            return { status: 'EXPIRED' as const };
          }

          if (reset.attempts >= 5) {
            return { status: 'TOO_MANY_ATTEMPTS' as const };
          }

          // Incorrect OTP: atomically increment attempts.
          if (reset.otpHash !== data.otpHash) {
            const updated = await tx.passwordReset.updateMany({
              where: {
                id: reset.id,
                consumedAt: null,
                verifiedAt: null,
                expiresAt: { gt: now },
                attempts: { lt: 5 },
              },
              data: {
                attempts: { increment: 1 },
              },
            });

            return updated.count === 1
              ? { status: 'INVALID_OTP' as const }
              : { status: 'TOO_MANY_ATTEMPTS' as const };
          }

          // Correct OTP: issue the hashed reset token.
          const updated = await tx.passwordReset.updateMany({
            where: {
              id: reset.id,
              consumedAt: null,
              verifiedAt: null,
              expiresAt: { gt: now },
              attempts: { lt: 5 },
            },
            data: {
              verifiedAt: now,
              resetTokenHash: data.resetTokenHash,
              resetTokenExpiresAt: data.resetTokenExpiresAt,
            },
          });

          if (updated.count !== 1) {
            return { status: 'INVALID' as const };
          }

          return { status: 'VERIFIED' as const };
        },
        {
          isolationLevel: 'Serializable',
        },
      ),
    );
  }

  // -------------------- RESET PASSWORD --------------------

  async resetPassword(data: {
    resetTokenHash: string;
    passwordHash: string;
  }) {
    return this.prisma.$transaction(async (tx) => {
      const now = new Date();

      const reset = await tx.passwordReset.findUnique({
        where: {
          resetTokenHash: data.resetTokenHash,
        },
      });

      if (
        !reset ||
        !reset.verifiedAt ||
        reset.consumedAt ||
        !reset.resetTokenExpiresAt ||
        reset.resetTokenExpiresAt <= now
      ) {
        return { status: 'INVALID' as const };
      }

      // Atomically claim the reset token.
      const claimed = await tx.passwordReset.updateMany({
        where: {
          id: reset.id,
          verifiedAt: { not: null },
          consumedAt: null,
          resetTokenExpiresAt: { gt: now },
        },
        data: {
          consumedAt: now,
        },
      });

      if (claimed.count !== 1) {
        return { status: 'INVALID' as const };
      }

      await tx.user.update({
        where: { id: reset.userId },
        data: {
          passwordHash: data.passwordHash,
          tokenVersion: {
            increment: 1,
          },
        },
      });

      // Revoke all existing refresh sessions.
      await tx.refreshToken.updateMany({
        where: {
          userId: reset.userId,
          revokedAt: null,
        },
        data: {
          revokedAt: now,
        },
      });

      // Invalidate any other outstanding reset requests.
      await tx.passwordReset.updateMany({
        where: {
          userId: reset.userId,
          id: { not: reset.id },
          consumedAt: null,
        },
        data: {
          consumedAt: now,
        },
      });

      return { status: 'RESET' as const };
    });
  }
}
