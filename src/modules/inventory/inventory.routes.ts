import { Router } from 'express';
import { inventoryController } from './inventory.controller';
import { validate } from '../../middleware/validate';
import { inventoryRateLimiter } from '../../middleware/rateLimiter';
import {
  ListInventorySchema,
  AddInventorySchema,
  UpdateInventorySchema,
  BulkInventorySchema,
  DeleteInventorySchema,
} from './inventory.schemas';

// Mounted at /pharmacies/:pharmacy_id/inventory
const router = Router({ mergeParams: true });

// GET /pharmacies/:pharmacy_id/inventory
router.get('/', validate(ListInventorySchema), inventoryController.list);

// POST /pharmacies/:pharmacy_id/inventory
router.post('/', inventoryRateLimiter, validate(AddInventorySchema), inventoryController.add);

// POST /pharmacies/:pharmacy_id/inventory/bulk
router.post('/bulk', inventoryRateLimiter, validate(BulkInventorySchema), inventoryController.bulk);

// PATCH /pharmacies/:pharmacy_id/inventory/:inventory_id
router.patch('/:inventory_id', inventoryRateLimiter, validate(UpdateInventorySchema), inventoryController.update);

// DELETE /pharmacies/:pharmacy_id/inventory/:inventory_id
router.delete('/:inventory_id', validate(DeleteInventorySchema), inventoryController.remove);

export { router as inventoryRouter };
