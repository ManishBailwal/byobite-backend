
import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Query,
  Req,
  UseGuards,
    Post,
  Delete,
} from '@nestjs/common';

import { Request } from 'express';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';

import { AdminService } from './admin.service.js';
import { UserQueryDto } from './dto/user-query.dto.js';
import { SuspendUserDto } from './dto/suspend-user.dto.js';
import { ToggleTestAccountDto } from './dto/toggle-test-account.dto.js';
import { CreateAdminDto } from './dto/create-admin.dto.js';
import { AdminQueryDto } from './dto/admin-query.dto.js';

interface AuthenticatedRequest extends Request {
  user: {
    sub: string;
    email: string;
    role: string;
  };
}

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN', 'SUPER_ADMIN')
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
  ) {}

  // -------------------- DASHBOARD --------------------

  @Get('dashboard')
  getDashboard() {
    return this.adminService.getDashboardStats();
  }

  // -------------------- LIST USERS --------------------

  @Get('users')
  getUsers(@Query() query: UserQueryDto) {
    return this.adminService.getUsers(query);
  }

  // -------------------- USER DETAILS --------------------

  @Get('users/:id')
  getUserDetails(@Param('id') id: string) {
    return this.adminService.getUserDetails(id);
  }

  // -------------------- SUSPEND USER --------------------

  @Patch('users/:id/suspend')
  suspendUser(
    @Param('id') id: string,
    @Body() dto: SuspendUserDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.adminService.suspendUser(
      id,
      req.user.sub,
      dto.reason,
    );
  }

  // -------------------- ACTIVATE USER --------------------

  @Patch('users/:id/activate')
  activateUser(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.adminService.activateUser(
      id,
      req.user.sub,
    );
  }

  // -------------------- TOGGLE TEST ACCOUNT --------------------

@Patch('users/:id/test-account')
toggleTestAccount(
  @Param('id') id: string,
  @Body() dto: ToggleTestAccountDto,
) {
  return this.adminService.toggleTestAccount(
    id,
    dto.isTestAccount,
  );
}


  // -------------------- ADMIN MANAGEMENT --------------------

  @Post('admins')
  @Roles('SUPER_ADMIN')
  createAdmin(@Body() dto: CreateAdminDto) {
    return this.adminService.createAdmin(dto);
  }

  @Get('admins')
  @Roles('ADMIN', 'SUPER_ADMIN')
  getAdmins(@Query() query: AdminQueryDto) {
    return this.adminService.getAdmins(query);
  }

  @Delete('admins/:id')
  @Roles('SUPER_ADMIN')
  deleteAdmin(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.adminService.deleteAdmin(
      id,
      req.user.sub,
    );
  }

}
