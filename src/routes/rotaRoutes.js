import { Router } from 'express';
import * as rota from '../controllers/rotaController.js';
import { authenticate, rejectDemoWrites, requirePermissions } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validate.js';
import {
  createMyRequestSchema,
  createServiceSchema,
  createShiftSchema,
  createShiftTypeSchema,
  dashboardQuerySchema,
  decideRequestSchema,
  listRequestsQuerySchema,
  listShiftsQuerySchema,
  myRotaQuerySchema,
  publishRotaSchema,
  recordAbsenceSchema,
  rotaIdParamSchema,
  saveStaffingSchema,
  staffCheckQuerySchema,
  updateServiceSchema,
  updateShiftSchema,
  updateShiftTypeSchema,
} from '../validators/rotaValidators.js';

const router = Router();
const params = rotaIdParamSchema;

router.use(authenticate, rejectDemoWrites);

// Every signed-in user, own shifts and requests only.
router.get('/my', validateRequest({ query: myRotaQuerySchema }), rota.getMine);
router.get('/my/requests', rota.getMyRequests);
router.post('/my/requests', validateRequest({ body: createMyRequestSchema }), rota.postMyRequest);
router.post('/my/requests/:id/cancel', validateRequest({ params }), rota.postCancelMyRequest);
router.get('/my/swap-options', rota.getSwapOptions);

// Everything below is for managers.
router.use(requirePermissions('rota:manage'));

router.get('/options', rota.getOptions);
router.post('/services', validateRequest({ body: createServiceSchema }), rota.postService);
router.patch('/services/:id', validateRequest({ params, body: updateServiceSchema }), rota.patchService);
router.put('/services/:id/staffing', validateRequest({ params, body: saveStaffingSchema }), rota.putStaffing);
router.post('/shift-types', validateRequest({ body: createShiftTypeSchema }), rota.postShiftType);
router.patch('/shift-types/:id', validateRequest({ params, body: updateShiftTypeSchema }), rota.patchShiftType);
router.get('/shifts', validateRequest({ query: listShiftsQuerySchema }), rota.getShifts);
router.post('/shifts', validateRequest({ body: createShiftSchema }), rota.postShift);
router.patch('/shifts/:id', validateRequest({ params, body: updateShiftSchema }), rota.patchShift);
router.delete('/shifts/:id', validateRequest({ params }), rota.removeShift);
router.post('/publish', validateRequest({ body: publishRotaSchema }), rota.postPublish);
router.get('/staff-check', validateRequest({ query: staffCheckQuerySchema }), rota.getStaffCheck);
router.get('/dashboard', validateRequest({ query: dashboardQuerySchema }), rota.getDashboard);
router.get('/requests', validateRequest({ query: listRequestsQuerySchema }), rota.getRequests);
router.post('/requests', validateRequest({ body: recordAbsenceSchema }), rota.postAbsence);
router.patch('/requests/:id', validateRequest({ params, body: decideRequestSchema }), rota.patchRequest);

export default router;
