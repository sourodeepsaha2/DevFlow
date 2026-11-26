export type JobStatus =
  | 'PENDING'
  | 'QUEUED'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'FAILED'
  | 'RETRYING'
  | 'CANCELLED';

export type JobPriority = 'CRITICAL' | 'HIGH' | 'NORMAL' | 'LOW';

export type LogLevel = 'INFO' | 'WARN' | 'ERROR';

export interface User {
  id: string;
  email: string;
  name?: string;
  createdAt: string;
}

export interface ExecutionLog {
  id: string;
  jobId: string;
  level: LogLevel;
  message: string;
  metadata?: Record<string, any>;
  createdAt: string;
}

export interface Job {
  id: string;
  userId: string;
  name: string;
  payload: Record<string, any> | any[];
  status: JobStatus;
  priority: JobPriority;
  attempts: number;
  maxAttempts: number;
  scheduledAt?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  failedAt?: string | null;
  idempotencyKey?: string | null;
  createdAt: string;
  updatedAt: string;
  logs?: ExecutionLog[];
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedJobsResponse {
  jobs: Job[];
  pagination: Pagination;
}

export interface JobStats {
  total: number;
  pending: number;
  queued: number;
  processing: number;
  completed: number;
  failed: number;
  retrying: number;
  cancelled: number;
}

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

export interface HealthResponse {
  status: 'healthy' | 'unhealthy';
  timestamp: string;
  uptime: number;
  services: {
    database: {
      status: 'healthy' | 'unhealthy';
      latencyMs?: number;
      error?: string;
    };
    redis: {
      status: 'healthy' | 'unhealthy';
      latencyMs?: number;
      error?: string;
    };
  };
}

export interface CreateJobInput {
  name: string;
  payload: Record<string, any> | any[];
  priority?: JobPriority;
  maxAttempts?: number;
  scheduledAt?: string;
  idempotencyKey?: string;
}

export interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data: T;
  pagination?: Pagination;
  error?: {
    message: string;
    details?: any;
  };
}
