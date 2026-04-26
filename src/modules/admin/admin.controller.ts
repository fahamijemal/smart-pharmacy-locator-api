import { Request, Response, NextFunction } from 'express';
import { AdminService } from './admin.service';
import { sendSuccess, sendCreated, sendError, sendUnauthorized } from '../../utils/response';

const adminService = new AdminService();

export const adminController = {
  // ─── Users ─────────────────────────────────────────────────────────────────

  async listUsers(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await adminService.listUsers(req.query as Record<string, string>);
      res.json({ success: true, ...result, message: 'Users retrieved' });
    } catch (err) {
      next(err);
    }
  },

  async updateUser(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.userId) { sendUnauthorized(res); return; }
      const user = await adminService.updateUser(req.userId, req.params.id, req.body);
      sendSuccess(res, user, 'User updated');
    } catch (err: unknown) {
      const e = err as Error & { statusCode?: number };
      if (e.statusCode === 400) sendError(res, 400, 'BAD_REQUEST', e.message);
      else if (e.statusCode === 404) sendError(res, 404, 'NOT_FOUND', e.message);
      else next(err);
    }
  },

  // ─── Pharmacies ────────────────────────────────────────────────────────────

  async listPharmacies(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await adminService.listPharmacies(req.query as Record<string, string>);
      res.json({ success: true, ...result, message: 'Pharmacies retrieved' });
    } catch (err) {
      next(err);
    }
  },

  async approvePharmacy(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.userId) { sendUnauthorized(res); return; }
      const result = await adminService.approvePharmacy(req.userId, req.params.id);
      sendSuccess(res, result, 'Pharmacy approved');
    } catch (err: unknown) {
      const e = err as Error & { statusCode?: number };
      if (e.statusCode === 404) sendError(res, 404, 'NOT_FOUND', e.message);
      else if (e.statusCode === 422) sendError(res, 422, 'UNPROCESSABLE_ENTITY', e.message);
      else next(err);
    }
  },

  async rejectPharmacy(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await adminService.rejectPharmacy(req.params.id, req.body.reason);
      sendSuccess(res, result, 'Pharmacy rejected');
    } catch (err: unknown) {
      const e = err as Error & { statusCode?: number };
      if (e.statusCode === 404) sendError(res, 404, 'NOT_FOUND', e.message);
      else if (e.statusCode === 422) sendError(res, 422, 'UNPROCESSABLE_ENTITY', e.message);
      else next(err);
    }
  },

  async suspendPharmacy(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await adminService.suspendPharmacy(req.params.id, req.body.reason);
      sendSuccess(res, result, 'Pharmacy suspended');
    } catch (err: unknown) {
      const e = err as Error & { statusCode?: number };
      if (e.statusCode === 404) sendError(res, 404, 'NOT_FOUND', e.message);
      else next(err);
    }
  },

  // ─── Medicines ─────────────────────────────────────────────────────────────

  async listMedicines(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { is_active, page, limit } = req.query as Record<string, string>;
      const result = await adminService.listMedicines({
        is_active: is_active !== undefined ? is_active === 'true' : undefined,
        page: page ? parseInt(page) : undefined,
        limit: limit ? parseInt(limit) : undefined,
      });
      res.json({ success: true, ...result, message: 'Medicines retrieved' });
    } catch (err) {
      next(err);
    }
  },

  async createMedicine(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const medicine = await adminService.createMedicine(req.body);
      sendCreated(res, medicine, 'Medicine created');
    } catch (err: unknown) {
      const e = err as Error & { statusCode?: number };
      if (e.statusCode === 409) sendError(res, 409, 'CONFLICT', e.message);
      else next(err);
    }
  },

  async updateMedicine(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const medicine = await adminService.updateMedicine(req.params.id, req.body);
      sendSuccess(res, medicine, 'Medicine updated');
    } catch (err: unknown) {
      const e = err as Error & { statusCode?: number };
      if (e.statusCode === 404) sendError(res, 404, 'NOT_FOUND', e.message);
      else next(err);
    }
  },

  // ─── Stats & Activity ──────────────────────────────────────────────────────

  async getStats(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { period } = req.query as { period?: '7d' | '30d' | '90d' };
      const stats = await adminService.getStats(period);
      sendSuccess(res, stats, 'Stats retrieved');
    } catch (err) {
      next(err);
    }
  },

  async getActivity(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { type, page, limit } = req.query as Record<string, string>;
      const result = await adminService.getActivity({
        type,
        page: page ? parseInt(page) : undefined,
        limit: limit ? parseInt(limit) : undefined,
      });
      sendSuccess(res, result.data, 'Activity feed retrieved');
    } catch (err) {
      next(err);
    }
  },
};
