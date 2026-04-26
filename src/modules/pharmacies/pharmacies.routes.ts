import { Router } from 'express';
import { pharmaciesController } from './pharmacies.controller';
import { validate } from '../../middleware/validate';
import { logoUpload } from '../../middleware/upload';
import { searchRateLimiter } from '../../middleware/rateLimiter';
import {
  CreatePharmacySchema,
  UpdatePharmacySchema,
  NearbyQuerySchema,
  PharmacyIdSchema,
} from './pharmacies.schemas';

const router = Router();

// GET /pharmacies/nearby
router.get('/nearby', searchRateLimiter, validate(NearbyQuerySchema), pharmaciesController.getNearby);

// GET /pharmacies/:id
router.get('/:id', validate(PharmacyIdSchema), pharmaciesController.getById);

// POST /pharmacies
router.post('/', validate(CreatePharmacySchema), pharmaciesController.create);

// PUT /pharmacies/:id
router.put('/:id', validate(UpdatePharmacySchema), pharmaciesController.update);

// POST /pharmacies/:id/logo
router.post('/:id/logo', logoUpload.single('logo'), pharmaciesController.uploadLogo);

export { router as pharmaciesRouter };
