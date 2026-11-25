import { Request, Response, NextFunction } from 'express';
import { healthService } from '../services/health.service';

export class HealthController {
  async getHealth(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const health = await healthService.getHealthStatus();
      
      // Return 200 OK for healthy or degraded (still serving traffic), 503 Service Unavailable if unhealthy
      const statusCode = health.status === 'unhealthy' ? 503 : 200;
      
      res.status(statusCode).json(health);
    } catch (error) {
      next(error);
    }
  }
}

export const healthController = new HealthController();
