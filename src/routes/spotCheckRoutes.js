import { Router } from 'express';
import * as safety from '../controllers/safetyController.js';
import { authenticate, rejectDemoWrites, requirePermissions } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validate.js';
import { recordIdParamSchema } from '../validators/careValidators.js';
import { createSpotCheckSchema, spotCheckQuerySchema, updateSpotCheckSchema } from '../validators/safetyValidators.js';

const router = Router();

// Spot checks judge staff practice, so they follow the same access as supervisions.
router.use(authenticate, rejectDemoWrites, requirePermissions('staff_records:manage'));

router.get('/', validateRequest({ query: spotCheckQuerySchema }), safety.getSpotChecks);
router.post('/', validateRequest({ body: createSpotCheckSchema }), safety.postSpotCheck);
router.put('/:id', validateRequest({ params: recordIdParamSchema, body: updateSpotCheckSchema }), safety.putSpotCheck);

export default router;
