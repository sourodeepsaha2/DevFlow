import { Job as BullJob } from 'bullmq';
import { JobQueueData } from '../config/queue';
import { jobExecutionService } from '../services/job-execution.service';
import { logger } from '../utils/logger';

export interface SimulatedJobResult {
  status: 'success';
  jobId: string;
  name: string;
  processedAt: string;
  durationMs: number;
  output: unknown;
}

/**
 * BullMQ Job Processor function.
 * Orchestrates job execution lifecycle and delegates database state changes to JobExecutionService.
 */
export async function jobProcessor(job: BullJob<JobQueueData>): Promise<SimulatedJobResult | { skipped: boolean }> {
  const startTime = Date.now();
  const { jobId, name, payload } = job.data;

  logger.info(`Worker picked up BullMQ job ${job.id} for database Job ID: ${jobId} ('${name}')`);

  // Step 1: Transition database status to PROCESSING and increment attempts
  const dbJob = await jobExecutionService.markJobProcessing(jobId);
  if (!dbJob) {
    logger.warn(`Skipping BullMQ job ${job.id} because database record ${jobId} does not exist.`);
    return { skipped: true };
  }

  try {
    // Step 2: Execute task (configurable simulated asynchronous workload)
    const taskPayload = (payload as Record<string, unknown>) || {};
    const durationMs =
      typeof taskPayload.durationMs === 'number'
        ? taskPayload.durationMs
        : typeof taskPayload.simulatedDurationMs === 'number'
        ? taskPayload.simulatedDurationMs
        : 100; // default 100ms for fast execution

    if (durationMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, durationMs));
    }

    // Check if simulation was requested to fail
    if (taskPayload.shouldFail === true || taskPayload.failReason) {
      const reason =
        typeof taskPayload.failReason === 'string'
          ? taskPayload.failReason
          : 'Simulated task execution failure as requested in payload';
      throw new Error(reason);
    }

    const elapsed = Date.now() - startTime;
    const result: SimulatedJobResult = {
      status: 'success',
      jobId,
      name,
      processedAt: new Date().toISOString(),
      durationMs: elapsed,
      output: taskPayload.output || {
        message: `Task '${name}' completed successfully`,
        processedItems: taskPayload.items ? (taskPayload.items as unknown[]).length : 1,
      },
    };

    // Step 3: Transition database status to COMPLETED and record result
    await jobExecutionService.markJobCompleted(jobId, result, elapsed);

    return result;
  } catch (err: unknown) {
    const elapsed = Date.now() - startTime;
    const error = err instanceof Error ? err : new Error(String(err));

    // Step 4: Transition database status to FAILED and record error trace
    await jobExecutionService.markJobFailed(jobId, error, elapsed);

    // Re-throw so BullMQ registers the job failure in Redis
    throw error;
  }
}
