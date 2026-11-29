
import { Controller, Get } from '@nestjs/common';
import { RedisService } from './redis.service.js';

@Controller('redis')
export class RedisController {
  constructor(private readonly redisService: RedisService) {}

  @Get('health')
  async health() {
    const response = await this.redisService.testConnection();

    return {
      status: 'success',
      redis: response,
    };
  }
}
