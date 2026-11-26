import { Request, Response, NextFunction } from 'express';
import { monitoringService } from '../services/monitoring.service';

export class MonitoringController {
  async getMonitoringStats(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const stats = await monitoringService.getMonitoringStats();
      res.status(200).json({
        success: true,
        data: stats,
      });
    } catch (error) {
      next(error);
    }
  }
}

export const monitoringController = new MonitoringController();
