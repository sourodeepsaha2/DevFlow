import { get } from './api';
import { ApiResponse, HealthResponse, MonitoringStats } from '../types/api';

export const monitoringService = {
  async getMonitoringStats(): Promise<MonitoringStats> {
    const res = await get<ApiResponse<MonitoringStats>>('/api/monitoring/stats');
    return res.data;
  },

  async getHealth(): Promise<HealthResponse> {
    const res = await get<HealthResponse>('/health');
    return res;
  },
};
