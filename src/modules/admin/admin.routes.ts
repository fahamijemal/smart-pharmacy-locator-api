import { Router } from 'express';
import { adminController } from './admin.controller';
import { validate } from '../../middleware/validate';
import {
  ListUsersSchema,
  UpdateUserSchema,
  ListPharmaciesAdminSchema,
  PharmacyIdSchema,
  RejectPharmacySchema,
  SuspendPharmacySchema,
  ListMedicinesAdminSchema,
  CreateMedicineSchema,
  UpdateMedicineSchema,
  StatsQuerySchema,
  ActivityQuerySchema,
} from './admin.schemas';

const router = Router();

// ─── Users ────────────────────────────────────────────────────────────────────
// GET /admin/users
router.get('/users', validate(ListUsersSchema), adminController.listUsers);
// PATCH /admin/users/:id
router.patch('/users/:id', validate(UpdateUserSchema), adminController.updateUser);

// ─── Pharmacies ───────────────────────────────────────────────────────────────
// GET /admin/pharmacies
router.get('/pharmacies', validate(ListPharmaciesAdminSchema), adminController.listPharmacies);
// PATCH /admin/pharmacies/:id/approve
router.patch('/pharmacies/:id/approve', validate(PharmacyIdSchema), adminController.approvePharmacy);
// PATCH /admin/pharmacies/:id/reject
router.patch('/pharmacies/:id/reject', validate(RejectPharmacySchema), adminController.rejectPharmacy);
// PATCH /admin/pharmacies/:id/suspend
router.patch('/pharmacies/:id/suspend', validate(SuspendPharmacySchema), adminController.suspendPharmacy);

// ─── Medicines ────────────────────────────────────────────────────────────────
// GET /admin/medicines
router.get('/medicines', validate(ListMedicinesAdminSchema), adminController.listMedicines);
// POST /admin/medicines
router.post('/medicines', validate(CreateMedicineSchema), adminController.createMedicine);
// PUT /admin/medicines/:id
router.put('/medicines/:id', validate(UpdateMedicineSchema), adminController.updateMedicine);

// ─── Stats & Activity ─────────────────────────────────────────────────────────
// GET /admin/stats
router.get('/stats', validate(StatsQuerySchema), adminController.getStats);
// GET /admin/activity
router.get('/activity', validate(ActivityQuerySchema), adminController.getActivity);

export { router as adminRouter };
