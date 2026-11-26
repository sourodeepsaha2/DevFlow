import { JobStatus, LogLevel } from '@prisma/client';
import { prisma } from '../config/database';
import { jobQueue } from '../queues/job.queue';
import { jobProducer } from '../queues/job.producer';
import { logger } from '../utils/logger';

export class ReconciliationService {
  /**
   * Reconcile orphaned or unreconciled jobs.
   * Finds jobs in PENDING or QUEUED state in PostgreSQL that are missing from BullMQ
   * (e.g. following an unexpected worker crash, power failure, or Redis restart)
   * and re-enqueues them safely.
   */
  async reconcileOrphanedJobs(): Promise<number> {
    try {
      const candidates = await prisma.job.findMany({
        where: {
          status: { in: [JobStatus.PENDING, JobStatus.QUEUED] },
        },
      });

      if (candidates.length === 0) {
        return 0;
      }

      let reconciledCount = 0;

      for (const job of candidates) {
        const bullJob = await jobQueue.getJob(job.id);

        // If not found in BullMQ queue, it was orphaned
        if (!bullJob) {
          logger.warn(`Orphaned job detected: ${job.id} ('${job.name}', status: ${job.status}). Re-enqueuing...`);

          await prisma.executionLog.create({
            data: {
              jobId: job.id,
              level: LogLevel.WARN,
              message: 'Orphaned job detected during recovery reconciliation; re-enqueued to BullMQ',
              metadata: {
                reconciledAt: new Date().toISOString(),
                previousStatus: job.status,
              },
            },
          });

          await jobProducer.enqueueJob(job);
          reconciledCount++;
        }
      }

      if (reconciledCount > 0) {
        logger.info(`Reconciliation complete: Successfully recovered ${reconciledCount} orphaned jobs.`);
      }

      return reconciledCount;
    } catch (err) {
      logger.error('Error during orphaned job reconciliation:', err);
      return 0;
    }
  }
}

export const reconciliationService = new ReconciliationService();
