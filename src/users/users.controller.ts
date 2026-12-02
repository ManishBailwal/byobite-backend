
import {
  Controller,
  Get,
  Param,
  Req,
  UseGuards,
} from '@nestjs/common';

import type { Request } from 'express';

import { UsersService } from './users.service.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';

type AuthenticatedRequest = Request & {
  user: {
    id: string;
    role: string;
  };
};

@Controller('users')
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
  ) {}

  // =====================================================
  // USER - DASHBOARD
  // =====================================================

  @Get('me/dashboard')
  @UseGuards(JwtAuthGuard)
  getMyDashboard(
    @Req() req: AuthenticatedRequest,
  ) {
    return this.usersService.getDashboard(req.user.id);
  }

  // =====================================================
  // USER - BITE BOOKING DETAILS
  // =====================================================

  @Get('me/bites/:biteId/details')
@UseGuards(JwtAuthGuard)
getBiteDetails(
  @Param('biteId') biteId: string,
  @Req() req: AuthenticatedRequest,
) {
  return this.usersService.getBiteDetails(
    req.user.id,
    biteId,
  );
}
}
