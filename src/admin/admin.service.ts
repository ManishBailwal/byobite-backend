
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AdminRepository } from './admin.repository.js';
import { UserQueryDto } from './dto/user-query.dto.js';
import { CreateAdminDto } from './dto/create-admin.dto.js';
import { AdminQueryDto } from './dto/admin-query.dto.js';

@Injectable()
export class AdminService {
  constructor(
    private readonly adminRepository: AdminRepository,
  ) {}

  async getDashboardStats() {
    const stats = await this.adminRepository.getDashboardStats();

    return {
      message: 'Dashboard statistics retrieved successfully',
      data: stats,
    };
  }

  async getUsers(query: UserQueryDto) {
    return this.adminRepository.findAllUsers({
      page: query.page,
      limit: query.limit,
      search: query.search?.trim(),
      role: query.role,
      isActive: query.isActive,
    });
  }

  async getUserDetails(userId: string) {
    const user = await this.adminRepository.findUserDetails(userId);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  async suspendUser(
    userId: string,
    adminId: string,
    reason: string,
  ) {
    if (userId === adminId) {
      throw new BadRequestException(
        'You cannot suspend your own account',
      );
    }

    const target = await this.adminRepository.findUserDetails(userId);

    if (!target) {
      throw new NotFoundException('User not found');
    }

    if (!target.isActive) {
      throw new BadRequestException('User is already suspended');
    }

    return this.adminRepository.suspendUser(
      userId,
      adminId,
      reason.trim(),
    );
  }

  async activateUser(userId: string, adminId: string) {
    if (userId === adminId) {
      throw new BadRequestException(
        'You cannot change your own account status',
      );
    }

    const target = await this.adminRepository.findUserDetails(userId);

    if (!target) {
      throw new NotFoundException('User not found');
    }

    if (target.isActive) {
      throw new BadRequestException('User is already active');
    }

    return this.adminRepository.activateUser(userId);
  }

  async toggleTestAccount(
  userId: string,
  isTestAccount: boolean,
) {
  const target = await this.adminRepository.findUserDetails(userId);

  if (!target) {
    throw new NotFoundException('User not found');
  }

  if (target.isTestAccount === isTestAccount) {
    throw new BadRequestException(
      isTestAccount
        ? 'User is already a test account'
        : 'User is already a regular account',
    );
  }

  return this.adminRepository.toggleTestAccount(
    userId,
    isTestAccount,
  );
}


  // -------------------- CREATE ADMIN --------------------

  async createAdmin(dto: CreateAdminDto) {
    const email = dto.email.toLowerCase().trim();
    const phone = dto.phone.trim();

    // bcrypt has a 72-byte password limit.
    if (Buffer.byteLength(dto.password, 'utf8') > 72) {
      throw new BadRequestException(
        'Password must not exceed 72 bytes',
      );
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);

    try {
      const admin = await this.adminRepository.createAdmin({
        fullName: dto.fullName.trim(),
        email,
        phone,
        passwordHash,
      });

      return {
        message: 'Administrator created successfully',
        data: admin,
      };
    } catch (error) {
      if (
        error &&
        typeof error === 'object' &&
        'code' in error &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'An account with this email or phone already exists',
        );
      }

      throw error;
    }
  }

  // -------------------- LIST ADMINS --------------------

  async getAdmins(query: AdminQueryDto) {
    return this.adminRepository.findAllAdmins({
      page: query.page,
      limit: query.limit,
      search: query.search?.trim(),
    });
  }

  // -------------------- DELETE / DEACTIVATE ADMIN --------------------

  async deleteAdmin(
    userId: string,
    superAdminId: string,
  ) {
    if (userId === superAdminId) {
      throw new BadRequestException(
        'You cannot deactivate your own account',
      );
    }

    const result = await this.adminRepository.deactivateAdmin(
      userId,
      superAdminId,
    );

    if (!result) {
      throw new NotFoundException(
        'Active administrator not found',
      );
    }

    return {
      message: 'Administrator deactivated successfully',
      data: result,
    };
  }

}
