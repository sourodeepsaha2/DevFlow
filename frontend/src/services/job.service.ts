import { get, post, del } from './api';
import {
  ApiResponse,
  CreateJobInput,
  ExecutionLog,
  Job,
  JobStats,
  PaginatedJobsResponse,
} from '../types/api';

export interface GetJobsParams {
  page?: number;
  limit?: number;
  status?: string;
  priority?: string;
  search?: string;
}

export const jobService = {
  async getJobs(params: GetJobsParams = {}): Promise<PaginatedJobsResponse> {
    const query = new URLSearchParams();
    if (params.page) query.set('page', params.page.toString());
    if (params.limit) query.set('limit', params.limit.toString());
    if (params.status) query.set('status', params.status);
    if (params.priority) query.set('priority', params.priority);
    if (params.search && params.search.trim()) query.set('search', params.search.trim());

    const queryString = query.toString();
    const url = `/api/jobs${queryString ? `?${queryString}` : ''}`;

    const res = await get<ApiResponse<Job[]> & { pagination: any }>(url);
    return {
      jobs: res.data,
      pagination: res.pagination,
    };
  },

  async getJobStats(): Promise<JobStats> {
    const res = await get<ApiResponse<JobStats>>('/api/jobs/stats');
    return res.data;
  },

  async getJobById(id: string): Promise<Job> {
    const res = await get<ApiResponse<Job>>(`/api/jobs/${id}`);
    return res.data;
  },

  async getJobLogs(id: string): Promise<ExecutionLog[]> {
    const res = await get<ApiResponse<ExecutionLog[]>>(`/api/jobs/${id}/logs`);
    return res.data;
  },

  async createJob(input: CreateJobInput): Promise<Job> {
    const headers: Record<string, string> = {};
    if (input.idempotencyKey) {
      headers['Idempotency-Key'] = input.idempotencyKey;
    }

    const res = await post<ApiResponse<Job>>('/api/jobs', input, headers);
    return res.data;
  },

  async retryJob(id: string): Promise<Job> {
    const res = await post<ApiResponse<Job>>(`/api/jobs/${id}/retry`);
    return res.data;
  },

  async cancelJob(id: string): Promise<Job> {
    const res = await post<ApiResponse<Job>>(`/api/jobs/${id}/cancel`);
    return res.data;
  },

  async deleteJob(id: string): Promise<{ id: string }> {
    const res = await del<ApiResponse<{ id: string }>>(`/api/jobs/${id}`);
    return res.data;
  },
};
