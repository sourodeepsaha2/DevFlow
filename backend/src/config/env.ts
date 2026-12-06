import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

// Load .env file from backend directory or project root
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
// Fallback to local .env if not found
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.string().transform((val) => parseInt(val, 10)).default('5000'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  
  // Database configuration
  DATABASE_URL: z.string().url('DATABASE_URL must be a valid PostgreSQL connection URL'),
  
  // Redis configuration
  REDIS_URL: z
    .string()
    .optional()
    .transform((val) => {
      if (!val) return undefined;
      const cleaned = val.trim().replace(/^["']|["']$/g, '');
      return cleaned.length > 0 ? cleaned : undefined;
    }),
  REDIS_HOST: z.string().default('localhost'),
  REDIS_PORT: z.string().transform((val) => parseInt(val, 10)).default('6379'),
  REDIS_PASSWORD: z.string().optional().default(''),

  // Queue and Worker configuration
  QUEUE_NAME: z.string().default('devflow-jobs'),
  WORKER_CONCURRENCY: z
    .string()
    .transform((val) => parseInt(val, 10))
    .default('5'),
  QUEUE_RETRY_BASE_DELAY_MS: z
    .string()
    .transform((val) => parseInt(val, 10))
    .default('2000'),
  QUEUE_RETRY_MAX_DELAY_MS: z
    .string()
    .transform((val) => parseInt(val, 10))
    .default('30000'),
  WORKER_LOCK_DURATION_MS: z
    .string()
    .transform((val) => parseInt(val, 10))
    .default('30000'),
  WORKER_STALLED_INTERVAL_MS: z
    .string()
    .transform((val) => parseInt(val, 10))
    .default('15000'),
  WORKER_MAX_STALLED_COUNT: z
    .string()
    .transform((val) => parseInt(val, 10))
    .default('2'),

  // Auth
  JWT_SECRET: z.string().min(16, 'JWT_SECRET should be at least 16 characters long').default('devflow_default_secret_key_32_chars!'),
});

const parseEnv = () => {
  const result = envSchema.safeParse(process.env);

  if (!result.success) {
    const errorDetails = result.error.errors.map((e) => `  - ${e.path.join('.')}: ${e.message}`).join('\n');
    console.error(`\x1b[31m[Environment Validation Error]\x1b[0m Failed to parse environment variables:\n${errorDetails}`);
    throw new Error('Invalid environment configuration');
  }

  return result.data;
};

export const env = parseEnv();
export type Environment = z.infer<typeof envSchema>;
