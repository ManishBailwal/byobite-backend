import {
  Controller,
  Get,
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

  @Get('me/dashboard')
  @UseGuards(JwtAuthGuard)
  getMyDashboard(
    @Req() req: AuthenticatedRequest,
  ) {
    return this.usersService.getDashboard(req.user.id);
  }
}