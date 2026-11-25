import { env } from '../config/env';
import { checkDatabaseHealth, DatabaseHealthResult } from '../config/database';
import { checkRedisHealth, RedisHealthResult } from '../config/redis';

export interface HealthCheckResponse {
  status: 'healthy' | 'degraded' | 'unhealthy';
  timestamp: string;
  uptime: number;
  environment: string;
  system: {
    nodeVersion: string;
    memoryUsageMB: {
      rss: number;
      heapTotal: number;
      heapUsed: number;
    };
  };
  services: {
    api: {
      status: 'healthy';
      uptime: number;
    };
    database: DatabaseHealthResult;
    redis: RedisHealthResult;
  };
}

export class HealthService {
  async getHealthStatus(): Promise<HealthCheckResponse> {
    const memory = process.memoryUsage();
    
    // Check external services in parallel for low latency
    const [dbHealth, redisHealth] = await Promise.all([
      checkDatabaseHealth(),
      checkRedisHealth(),
    ]);

    let overallStatus: 'healthy' | 'degraded' | 'unhealthy' = 'healthy';

    if (dbHealth.status === 'unhealthy' && redisHealth.status === 'unhealthy') {
      overallStatus = 'unhealthy';
    } else if (dbHealth.status === 'unhealthy' || redisHealth.status === 'unhealthy') {
      overallStatus = 'degraded';
    }

    return {
      status: overallStatus,
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      environment: env.NODE_ENV,
      system: {
        nodeVersion: process.version,
        memoryUsageMB: {
          rss: Math.round((memory.rss / 1024 / 1024) * 100) / 100,
          heapTotal: Math.round((memory.heapTotal / 1024 / 1024) * 100) / 100,
          heapUsed: Math.round((memory.heapUsed / 1024 / 1024) * 100) / 100,
        },
      },
      services: {
        api: {
          status: 'healthy',
          uptime: process.uptime(),
        },
        database: dbHealth,
        redis: redisHealth,
      },
    };
  }
}

export const healthService = new HealthService();
