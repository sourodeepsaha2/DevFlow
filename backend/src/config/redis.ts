import Redis, { RedisOptions } from 'ioredis';
import { env } from './env';
import { logger } from '../utils/logger';

const redisOptions: RedisOptions = env.REDIS_URL
  ? {
      lazyConnect: true,
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
      retryStrategy(times) {
        return Math.min(times * 200, 3000);
      },
      tls: env.REDIS_URL.startsWith('rediss://') ? { rejectUnauthorized: false } : undefined,
    }
  : {
      host: env.REDIS_HOST,
      port: env.REDIS_PORT,
      password: env.REDIS_PASSWORD || undefined,
      lazyConnect: true,
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
      retryStrategy(times) {
        const delay = Math.min(times * 200, 3000);
        return delay;
      },
    };

export const redis = env.REDIS_URL
  ? new Redis(env.REDIS_URL, redisOptions)
  : new Redis(redisOptions);

redis.on('connect', () => {
  const target = env.REDIS_URL ? 'Redis URL endpoint' : `${env.REDIS_HOST}:${env.REDIS_PORT}`;
  logger.info(`Redis connected successfully to ${target}`);
});

redis.on('ready', () => {
  logger.info('Redis client ready');
});

redis.on('error', (err) => {
  logger.error('Redis error occurred:', { message: err.message });
});

redis.on('close', () => {
  logger.warn('Redis connection closed');
});

export interface RedisHealthResult {
  status: 'healthy' | 'unhealthy';
  latencyMs?: number;
  error?: string;
}

export async function checkRedisHealth(): Promise<RedisHealthResult> {
  const start = Date.now();
  try {
    if (redis.status === 'wait') {
      await redis.connect();
    }
    const pong = await redis.ping();
    const latencyMs = Date.now() - start;

    if (pong === 'PONG') {
      return {
        status: 'healthy',
        latencyMs,
      };
    }

    return {
      status: 'unhealthy',
      error: `Unexpected ping response: ${pong}`,
    };
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown Redis error';
    logger.error('Redis health check failed:', { error: errorMessage });
    return {
      status: 'unhealthy',
      error: errorMessage,
    };
  }
}

export async function disconnectRedis(): Promise<void> {
  try {
    await redis.quit();
    logger.info('Redis disconnected gracefully');
  } catch (error) {
    logger.error('Error disconnecting Redis:', error);
  }
}
