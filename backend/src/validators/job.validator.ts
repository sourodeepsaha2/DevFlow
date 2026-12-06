import { z } from 'zod';
import { JobPriority, JobStatus } from '@prisma/client';

export const createJobSchema = z.object({
  name: z.string().min(1, 'Job name is required').max(255, 'Job name cannot exceed 255 characters'),
  payload: z.record(z.any()).or(z.array(z.any())).default({}),
  priority: z.nativeEnum(JobPriority).default(JobPriority.NORMAL),
  maxAttempts: z.number().int().min(1, 'maxAttempts must be at least 1').max(10, 'maxAttempts cannot exceed 10').default(3),
  scheduledAt: z.string().datetime({ message: 'scheduledAt must be a valid ISO 8601 datetime' }).optional(),
  idempotencyKey: z.string().min(1).max(255).optional(),
});

export const getJobsQuerySchema = z.object({
  page: z
    .string()
    .optional()
    .transform((val) => (val ? Math.max(1, parseInt(val, 10) || 1) : 1)),
  limit: z
    .string()
    .optional()
    .transform((val) => (val ? Math.min(100, Math.max(1, parseInt(val, 10) || 10)) : 10)),
  status: z.nativeEnum(JobStatus).optional(),
  priority: z.nativeEnum(JobPriority).optional(),
  search: z
    .string()
    .trim()
    .max(200, 'Search query cannot exceed 200 characters')
    .optional(),
});

export const jobIdParamSchema = z.object({
  id: z.string().uuid('Job ID must be a valid UUID'),
});

export type CreateJobInput = z.infer<typeof createJobSchema>;
export type GetJobsQuery = z.infer<typeof getJobsQuerySchema>;
