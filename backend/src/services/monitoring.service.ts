import { jobQueue } from '../queues/job.queue';
import { heartbeatService, WorkerInstance } from './heartbeat.service';
import { checkDatabaseHealth } from '../config/database';
import { checkRedisHealth } from '../config/redis';
import { prisma } from '../config/database';
import { logger } from '../utils/logger';

export interface MonitoringStats {
  queue: {
    name: string;
    waiting: number;
    active: number;
    completed: number;
    failed: number;
    delayed: number;
    paused: number;
    total: number;
  };
  workers: {
    activeCount: number;
    totalCapacity: number;
    instances: WorkerInstance[];
  };
  system: {
    database: {
      status: string;
      latencyMs?: number;
      error?: string;
    };
    redis: {
      status: string;
      latencyMs?: number;
      error?: string;
    };
    uptimeSeconds: number;
    timestamp: string;
  };
  databaseJobs: {
    total: number;
    byStatus: Record<string, number>;
  };
}

export class MonitoringService {
  async getMonitoringStats(): Promise<MonitoringStats> {
    try {
      // 1. Gather queue counts from BullMQ in parallel
      const counts = await jobQueue
        .getJobCounts('waiting', 'active', 'completed', 'failed', 'delayed')
        .catch(() => ({
          waiting: 0,
          active: 0,
          completed: 0,
          failed: 0,
          delayed: 0,
        }));

      const waiting = counts.waiting || 0;
      const active = counts.active || 0;
      const completed = counts.completed || 0;
      const failed = counts.failed || 0;
      const delayed = counts.delayed || 0;
      const paused = 0;

      // 2. Fetch active worker instances from Redis heartbeats
      const instances = await heartbeatService.getActiveWorkers();
      const activeInstances = instances.filter((i) => i.status === 'active');
      const totalCapacity = activeInstances.reduce((sum, inst) => sum + (inst.concurrency || 0), 0);

      // 3. Fetch system health
      const [dbHealth, redisHealth] = await Promise.all([
        checkDatabaseHealth(),
        checkRedisHealth(),
      ]);

      // 4. Fetch database job aggregations
      const dbGroups = await prisma.job.groupBy({
        by: ['status'],
        _count: { status: true },
      });

      const byStatus: Record<string, number> = {};
      let totalDbJobs = 0;
      for (const g of dbGroups) {
        byStatus[g.status] = g._count.status;
        totalDbJobs += g._count.status;
      }

      return {
        queue: {
          name: jobQueue.name,
          waiting,
          active,
          completed,
          failed,
          delayed,
          paused,
          total: waiting + active + completed + failed + delayed,
        },
        workers: {
          activeCount: activeInstances.length,
          totalCapacity,
          instances,
        },
        system: {
          database: dbHealth,
          redis: redisHealth,
          uptimeSeconds: Math.floor(process.uptime()),
          timestamp: new Date().toISOString(),
        },
        databaseJobs: {
          total: totalDbJobs,
          byStatus,
        },
      };
    } catch (err) {
      logger.error('Error compiling monitoring stats:', err);
      throw err;
    }
  }
}

export const monitoringService = new MonitoringService();
