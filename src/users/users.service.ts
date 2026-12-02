
import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';

import { UsersRepository } from './users.repository.js';

@Injectable()
export class UsersService {
  constructor(
    private readonly usersRepository: UsersRepository,
  ) {}

  // Remove sensitive fields before returning user data.
  private sanitizeUser(user: any) {
    const {
      passwordHash,
      isTestAccount,
      testAccountAt,
      testAccountBy,
      ...safeUser
    } = user;

    return safeUser;
  }

  // Get user by ID
  async getById(id: string) {
    const user = await this.usersRepository.findById(id);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return this.sanitizeUser(user);
  }

  // Get user by email (internal authentication use)
  async getByEmail(email: string) {
    return this.usersRepository.findByEmail(email);
  }

  // Create a new user
  async createUser(data: {
    fullName: string;
    email: string;
    passwordHash?: string;
    phone: string;
  }) {
    if (await this.usersRepository.emailExists(data.email)) {
      throw new ConflictException('Email is already registered');
    }

    if (await this.usersRepository.phoneExists(data.phone)) {
      throw new ConflictException('Phone number is already registered');
    }

    return this.usersRepository.create({
      ...data,
      phone: data.phone.trim(),
    });
  }

  // Update user profile
  async updateProfile(
    id: string,
    data: {
      fullName?: string;
      email?: string;
      phone?: string;
      bio?: string;
      profileImage?: string;
    },
  ) {
    if (data.email) {
      const existing = await this.usersRepository.findByEmail(data.email);

      if (existing && existing.id !== id) {
        throw new ConflictException('Email is already registered');
      }
    }

    if (data.phone) {
      const existing = await this.usersRepository.findByPhone(
        data.phone.trim(),
      );

      if (existing && existing.id !== id) {
        throw new ConflictException('Phone number is already registered');
      }
    }

    const updatedUser = await this.usersRepository.update(id, data);

    return this.sanitizeUser(updatedUser);
  }

    // Get authenticated user's dashboard
  async getDashboard(userId: string) {
    const dashboard =
      await this.usersRepository.getDashboard(userId);

    if (!dashboard) {
      throw new NotFoundException('User not found');
    }

    return dashboard;
  }

  // Get Bite details for the authenticated user
async getBiteDetails(userId: string, biteId: string) {
  const biteDetails =
    await this.usersRepository.getBiteDetails(userId, biteId);

  if (!biteDetails) {
    throw new NotFoundException('Bite not found');
  }

  return biteDetails;
}
}
