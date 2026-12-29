import { Router } from 'express';
import * as safety from '../controllers/safetyController.js';
import { authenticate, rejectDemoWrites, requirePermissions } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validate.js';
import { recordIdParamSchema } from '../validators/careValidators.js';
import {
  createNotificationSchema,
  listNotificationsQuerySchema,
  listSafetyIncidentsQuerySchema,
  reviewParamsSchema,
  saveReviewSchema,
  updateNotificationSchema,
} from '../validators/safetyValidators.js';

const router = Router();
const canManage = requirePermissions('compliance:manage');

router.use(authenticate, rejectDemoWrites, requirePermissions('compliance:view'));

router.get('/', validateRequest({ query: listSafetyIncidentsQuerySchema }), safety.getSafetyIncidents);

router.get('/notifications', validateRequest({ query: listNotificationsQuerySchema }), safety.getNotifications);
router.post('/notifications', canManage, validateRequest({ body: createNotificationSchema }), safety.postNotification);
router.put(
  '/notifications/:id',
  canManage,
  validateRequest({ params: recordIdParamSchema, body: updateNotificationSchema }),
  safety.putNotification
);

router.get('/:id', validateRequest({ params: recordIdParamSchema }), safety.getSafetyIncident);
router.put(
  '/:id/reviews/:type',
  canManage,
  validateRequest({ params: reviewParamsSchema, body: saveReviewSchema }),
  safety.putIncidentReview
);

export default router;
