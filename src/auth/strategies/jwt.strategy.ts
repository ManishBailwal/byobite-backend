
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AuthRepository } from '../auth.repository.js';

interface JwtPayload {
  sub: string;
  email: string;
  role: string;
  tokenVersion: number;
}


@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly authRepository: AuthRepository) {
    const secret = process.env.JWT_ACCESS_SECRET;

    if (!secret) {
      throw new Error('JWT_ACCESS_SECRET is not configured');
    }

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  async validate(payload: JwtPayload) {
    if (
      !payload.sub ||
      !payload.email ||
      !payload.role ||
      !Number.isInteger(payload.tokenVersion)
    ) {
      throw new UnauthorizedException('Invalid access token');
    }

    const user = await this.authRepository.findUserById(payload.sub);

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    // Reject suspended accounts.
    if (!user.isActive) {
      throw new UnauthorizedException('Your account has been suspended');
    }

    // Reject revoked access tokens.
    if (user.tokenVersion !== payload.tokenVersion) {
      throw new UnauthorizedException('Access token has been revoked');
    }

    return {
      id: user.id,
      sub: user.id,
      email: user.email,
      role: user.role,
    };
  }
}
