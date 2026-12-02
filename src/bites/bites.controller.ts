
import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
  Delete,
} from '@nestjs/common';

import type { Request } from 'express';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { Public } from '../auth/decorators/public.decorator.js';

import { BitesService } from './bites.service.js';

import { GetBitesDto } from './dto/get-bites.dto.js';
import { CreateBiteDto } from './dto/create-bite.dto.js';
import { UpdateBiteDto } from './dto/update-bite.dto.js';
import { UpdateBiteStatusDto } from './dto/update-bite-status.dto.js';
import { CreateBookingDto } from './dto/create-booking.dto.js';

type AuthenticatedRequest = Request & {
  user: {
    id: string;
    role: string;
  };
};

@Controller()
export class BitesController {
  constructor(
    private readonly bitesService: BitesService,
  ) {}

  // =====================================================
  // PUBLIC - BROWSE BITES
  // =====================================================

  @Public()
  @Get('bites')
  findPublicBites(@Query() query: GetBitesDto) {
    return this.bitesService.findPublicBites(query);
  }

  // =====================================================
  // PUBLIC - BITE DETAILS
  // =====================================================

  @Public()
  @Get('bites/:id')
  findPublicBiteById(@Param('id') id: string) {
    return this.bitesService.findPublicBiteById(id);
  }

  // =====================================================
  // USER - CREATE BITE
  // =====================================================

  @Post('bites')
  @UseGuards(JwtAuthGuard)
  createUserBite(
    @Req() req: AuthenticatedRequest,
    @Body() data: CreateBiteDto,
  ) {
    return this.bitesService.create(data, req.user.id);
  }

  // =====================================================
  // HOST - DELETE OWN BITE
  // =====================================================

  @Delete('bites/:id')
  @UseGuards(JwtAuthGuard)
  deleteOwnBite(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.bitesService.deleteOwnBite(
      id,
      req.user.id,
    );
  }

  // =====================================================
  // ADMIN - BITE STATISTICS
  // =====================================================

  @Get('admin/bites/stats')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  getStats() {
    return this.bitesService.getStats();
  }

  // =====================================================
  // ADMIN - LIST ALL BITES
  // =====================================================

  @Get('admin/bites')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  findAll(@Query() query: GetBitesDto) {
    return this.bitesService.findAll(query);
  }

  // =====================================================
  // ADMIN - VIEW DELETED BITES (TRASH)
  // Keep this BEFORE the dynamic :id route
  // =====================================================

  @Get('admin/bites/trash')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  findDeletedBites(@Query() query: GetBitesDto) {
    return this.bitesService.findDeletedBites(query);
  }

  // =====================================================
  // ADMIN - BITE DETAILS
  // =====================================================

  @Get('admin/bites/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  findById(@Param('id') id: string) {
    return this.bitesService.findById(id);
  }

  // =====================================================
  // ADMIN - CREATE BITE
  // =====================================================

  @Post('admin/bites')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  createAdminBite(
    @Req() req: AuthenticatedRequest,
    @Body() data: CreateBiteDto,
  ) {
    return this.bitesService.create(data, req.user.id, {
      allowAdminHost: true,
    });
  }

  // =====================================================
  // ADMIN - UPDATE BITE
  // =====================================================

  @Patch('admin/bites/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  update(
    @Param('id') id: string,
    @Body() data: UpdateBiteDto,
  ) {
    return this.bitesService.update(id, data);
  }

  // =====================================================
  // ADMIN - UPDATE BITE STATUS
  // =====================================================

  @Patch('admin/bites/:id/status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  updateStatus(
    @Param('id') id: string,
    @Body() data: UpdateBiteStatusDto,
  ) {
    return this.bitesService.updateStatus(id, data.status);
  }

  // =====================================================
  // ADMIN - PARTICIPANTS
  // =====================================================

  @Get('admin/bites/:id/participants')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  findParticipants(@Param('id') id: string) {
    return this.bitesService.findParticipants(id);
  }

  // =====================================================
  // ADMIN - JOIN REQUESTS
  // =====================================================

  @Get('admin/bites/:id/requests')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  findJoinRequests(@Param('id') id: string) {
    return this.bitesService.findJoinRequests(id);
  }

  // =====================================================
  // ADMIN - PAYMENTS
  // =====================================================

  @Get('admin/bites/:id/payments')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  findPayments(@Param('id') id: string) {
    return this.bitesService.findPayments(id);
  }

  // =====================================================
// USER - BOOK A BITE
// =====================================================

@Post('bites/:id/bookings')
@UseGuards(JwtAuthGuard)
createBooking(
  @Req() req: AuthenticatedRequest,
  @Param('id') biteId: string,
  @Body() data: CreateBookingDto,
) {
  console.log('🔥 BOOKING CONTROLLER HIT');
  console.log('Bite ID:', biteId);
  console.log('User ID:', req.user.id);
  console.log('Guest Count:', data.guestCount ?? 1);

  return this.bitesService.createBooking(
    biteId,
    req.user.id,
    data.guestCount ?? 1,
  );
}

  // =====================================================
  // SUPER ADMIN - DELETE BITE
  // =====================================================

  @Delete('admin/bites/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SUPER_ADMIN')
  deleteBite(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.bitesService.deleteBite(
      id,
      req.user.id,
    );
  }
}
