
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from '@upstash/redis';

@Injectable()
export class RedisService {
  private readonly redis: Redis;

  constructor(private readonly configService: ConfigService) {
    this.redis = new Redis({
      url: this.configService.getOrThrow<string>(
        'UPSTASH_REDIS_REST_URL',
      ),
      token: this.configService.getOrThrow<string>(
        'UPSTASH_REDIS_REST_TOKEN',
      ),
    });
  }

  async set(
    key: string,
    value: unknown,
    ttlSeconds = 600,
  ): Promise<void> {
    await this.redis.set(key, JSON.stringify(value), {
      ex: ttlSeconds,
    });
  }

  async get<T>(key: string): Promise<T | null> {
    const value = await this.redis.get<string>(key);

    if (value === null) {
      return null;
    }

    return JSON.parse(value) as T;
  }

  async delete(key: string): Promise<void> {
    await this.redis.del(key);
  }

  async getTTL(key: string): Promise<number> {
    return this.redis.ttl(key);
  }

  async ping(): Promise<string> {
    return this.redis.ping();
  }

  async testConnection(): Promise<string> {
  return this.redis.ping();
}
}
