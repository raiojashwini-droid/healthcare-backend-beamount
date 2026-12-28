import { Router } from 'express';
import * as rota from '../controllers/rotaController.js';
import { authenticate, rejectDemoWrites, requirePermissions } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validate.js';
import {
  createServiceSchema,
  createShiftSchema,
  createShiftTypeSchema,
  listShiftsQuerySchema,
  myRotaQuerySchema,
  publishRotaSchema,
  rotaIdParamSchema,
  updateServiceSchema,
  updateShiftSchema,
  updateShiftTypeSchema,
} from '../validators/rotaValidators.js';

const router = Router();
const params = rotaIdParamSchema;

router.use(authenticate, rejectDemoWrites);

// Every signed-in user, own shifts only.
router.get('/my', validateRequest({ query: myRotaQuerySchema }), rota.getMine);

// Everything below is for managers.
router.use(requirePermissions('rota:manage'));

router.get('/options', rota.getOptions);
router.post('/services', validateRequest({ body: createServiceSchema }), rota.postService);
router.patch('/services/:id', validateRequest({ params, body: updateServiceSchema }), rota.patchService);
router.post('/shift-types', validateRequest({ body: createShiftTypeSchema }), rota.postShiftType);
router.patch('/shift-types/:id', validateRequest({ params, body: updateShiftTypeSchema }), rota.patchShiftType);
router.get('/shifts', validateRequest({ query: listShiftsQuerySchema }), rota.getShifts);
router.post('/shifts', validateRequest({ body: createShiftSchema }), rota.postShift);
router.patch('/shifts/:id', validateRequest({ params, body: updateShiftSchema }), rota.patchShift);
router.delete('/shifts/:id', validateRequest({ params }), rota.removeShift);
router.post('/publish', validateRequest({ body: publishRotaSchema }), rota.postPublish);

export default router;
