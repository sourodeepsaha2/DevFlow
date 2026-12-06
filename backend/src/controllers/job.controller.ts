import { Request, Response, NextFunction } from 'express';
import { jobService } from '../services/job.service';

export class JobController {
  async createJob(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user!.id;

      // Extract idempotency key from body or header fallback
      const headerKey =
        (req.headers['idempotency-key'] as string | undefined) ||
        (req.headers['x-idempotency-key'] as string | undefined);

      const input = {
        ...req.body,
        idempotencyKey: req.body.idempotencyKey || headerKey || undefined,
      };

      const job = await jobService.createJob(userId, input);

      res.status(201).json({
        success: true,
        message: 'Job created successfully',
        data: job,
      });
    } catch (error) {
      next(error);
    }
  }

  async listJobs(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user!.id;
      const result = await jobService.listJobs(userId, req.query as any);

      res.status(200).json({
        success: true,
        data: result.jobs,
        pagination: result.pagination,
      });
    } catch (error) {
      next(error);
    }
  }

  async getJobById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user!.id;
      const jobId = req.params.id as string;
      const job = await jobService.getJobById(userId, jobId);

      res.status(200).json({
        success: true,
        data: job,
      });
    } catch (error) {
      next(error);
    }
  }

  async getJobLogs(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user!.id;
      const jobId = req.params.id as string;
      const logs = await jobService.getJobLogs(userId, jobId);

      res.status(200).json({
        success: true,
        data: logs,
      });
    } catch (error) {
      next(error);
    }
  }

  async retryJob(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user!.id;
      const jobId = req.params.id as string;
      const job = await jobService.retryJob(userId, jobId);

      res.status(200).json({
        success: true,
        message: 'Job retry scheduled successfully',
        data: job,
      });
    } catch (error) {
      next(error);
    }
  }

  async cancelJob(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user!.id;
      const jobId = req.params.id as string;
      const job = await jobService.cancelJob(userId, jobId);

      res.status(200).json({
        success: true,
        message: 'Job cancelled successfully',
        data: job,
      });
    } catch (error) {
      next(error);
    }
  }

  async getJobStats(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user!.id;
      const stats = await jobService.getJobStats(userId);

      res.status(200).json({
        success: true,
        data: stats,
      });
    } catch (error) {
      next(error);
    }
  }

  async deleteJob(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user!.id;
      const jobId = req.params.id as string;
      const deleted = await jobService.deleteJob(userId, jobId);

      res.status(200).json({
        success: true,
        message: 'Job deleted successfully',
        data: deleted,
      });
    } catch (error) {
      next(error);
    }
  }
}

export const jobController = new JobController();
