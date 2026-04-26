import { Request, Response, NextFunction } from 'express';
import { PharmaciesService } from './pharmacies.service';
import { sendSuccess, sendCreated, sendError, sendUnauthorized } from '../../utils/response';

const pharmaciesService = new PharmaciesService();

export const pharmaciesController = {
  async getNearby(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { lat, lng, radius, city, page, limit } = req.query as Record<string, string>;
      const result = await pharmaciesService.getNearby({
        lat: parseFloat(lat),
        lng: parseFloat(lng),
        radius: radius ? parseFloat(radius) : undefined,
        city,
        page: page ? parseInt(page) : undefined,
        limit: limit ? parseInt(limit) : undefined,
      });
      res.json({ success: true, ...result, message: 'Pharmacies retrieved' });
    } catch (err) {
      next(err);
    }
  },

  async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const pharmacy = await pharmaciesService.getById(req.params.id);
      sendSuccess(res, pharmacy);
    } catch (err: unknown) {
      const e = err as Error & { statusCode?: number };
      if (e.statusCode === 404) sendError(res, 404, 'NOT_FOUND', e.message);
      else next(err);
    }
  },

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.userId) { sendUnauthorized(res); return; }
      const pharmacy = await pharmaciesService.create(req.userId, req.body);
      sendCreated(res, pharmacy, 'Pharmacy registered and pending approval');
    } catch (err: unknown) {
      const e = err as Error & { statusCode?: number };
      if (e.statusCode === 403) sendError(res, 403, 'FORBIDDEN', e.message);
      else if (e.statusCode === 409) sendError(res, 409, 'CONFLICT', e.message);
      else next(err);
    }
  },

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.userId) { sendUnauthorized(res); return; }
      const pharmacy = await pharmaciesService.update(req.userId, req.params.id, req.body);
      sendSuccess(res, pharmacy, 'Pharmacy updated');
    } catch (err: unknown) {
      const e = err as Error & { statusCode?: number };
      if (e.statusCode === 403) sendError(res, 403, 'FORBIDDEN', e.message);
      else if (e.statusCode === 404) sendError(res, 404, 'NOT_FOUND', e.message);
      else next(err);
    }
  },

  async uploadLogo(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.userId) { sendUnauthorized(res); return; }
      if (!req.file) { sendError(res, 400, 'BAD_REQUEST', 'No file uploaded'); return; }
      const result = await pharmaciesService.uploadLogo(req.userId, req.params.id, req.file);
      sendSuccess(res, result, 'Logo uploaded');
    } catch (err: unknown) {
      const e = err as Error & { statusCode?: number };
      if (e.statusCode === 403) sendError(res, 403, 'FORBIDDEN', e.message);
      else next(err);
    }
  },
};
