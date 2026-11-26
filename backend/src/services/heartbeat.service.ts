import os from 'os';
import { redis } from '../config/redis';
import { env } from '../config/env';
import { logger } from '../utils/logger';

export interface WorkerInstance {
  workerId: string;
  hostname: string;
  pid: number;
  concurrency: number;
  startedAt: string;
  lastHeartbeat: string;
  queue: string;
  status: 'active' | 'stale';
}

const HEARTBEAT_TTL_SECONDS = 15;
const HEARTBEAT_INTERVAL_MS = 5000;
const WORKER_KEY_PREFIX = 'devflow:worker:';

let currentWorkerId: string | null = null;
let heartbeatTimer: NodeJS.Timeout | null = null;

export class HeartbeatService {
  /**
   * Start publishing periodic heartbeats to Redis for the current worker process
   */
  async startWorkerHeartbeat(concurrency?: number): Promise<string> {
    const effectiveConcurrency = concurrency || env.WORKER_CONCURRENCY;
    const workerId = `worker-${os.hostname()}-${process.pid}-${Date.now().toString(36)}`;
    currentWorkerId = workerId;
    const startedAt = new Date().toISOString();

    const writeHeartbeat = async () => {
      try {
        if (redis.status === 'wait') {
          await redis.connect();
        }

        const data: WorkerInstance = {
          workerId,
          hostname: os.hostname(),
          pid: process.pid,
          concurrency: effectiveConcurrency,
          startedAt,
          lastHeartbeat: new Date().toISOString(),
          queue: env.QUEUE_NAME,
          status: 'active',
        };

        await redis.set(
          `${WORKER_KEY_PREFIX}${workerId}`,
          JSON.stringify(data),
          'EX',
          HEARTBEAT_TTL_SECONDS
        );
      } catch (err) {
        logger.error(`Failed to publish worker heartbeat for ${workerId}:`, err);
      }
    };

    // Initial heartbeat
    await writeHeartbeat();

    // Start recurring interval
    heartbeatTimer = setInterval(writeHeartbeat, HEARTBEAT_INTERVAL_MS);
    logger.info(`Worker heartbeat registered: ${workerId} [TTL: ${HEARTBEAT_TTL_SECONDS}s]`);

    return workerId;
  }

  /**
   * Remove current worker heartbeat from Redis upon clean shutdown
   */
  async stopWorkerHeartbeat(): Promise<void> {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }

    if (currentWorkerId) {
      try {
        if (redis.status === 'wait') {
          await redis.connect();
        }
        await redis.del(`${WORKER_KEY_PREFIX}${currentWorkerId}`);
        logger.info(`Worker heartbeat deregistered: ${currentWorkerId}`);
      } catch (err) {
        logger.error(`Error deregistering worker heartbeat for ${currentWorkerId}:`, err);
      } finally {
        currentWorkerId = null;
      }
    }
  }

  /**
   * Query all active worker instances from Redis keys
   */
  async getActiveWorkers(): Promise<WorkerInstance[]> {
    try {
      if (redis.status === 'wait') {
        await redis.connect();
      }

      const keys = await redis.keys(`${WORKER_KEY_PREFIX}*`);
      if (keys.length === 0) {
        return [];
      }

      const values = await redis.mget(...keys);
      const workers: WorkerInstance[] = [];

      for (const val of values) {
        if (!val) continue;
        try {
          const parsed = JSON.parse(val) as WorkerInstance;
          // Verify heartbeat age
          const lastHeartbeatTime = new Date(parsed.lastHeartbeat).getTime();
          const ageMs = Date.now() - lastHeartbeatTime;

          // If within TTL (15s), mark active; otherwise stale
          parsed.status = ageMs <= HEARTBEAT_TTL_SECONDS * 1000 ? 'active' : 'stale';
          workers.push(parsed);
        } catch {
          // ignore corrupted keys
        }
      }

      // Sort by start time descending
      return workers.sort(
        (a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime()
      );
    } catch (err) {
      logger.error('Failed to query active workers from Redis:', err);
      return [];
    }
  }
}

export const heartbeatService = new HeartbeatService();
