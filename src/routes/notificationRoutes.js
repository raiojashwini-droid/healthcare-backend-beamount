import { Router } from 'express';
import { z } from 'zod';
import { getPrismaClient } from '../config/prisma.js';
import { authenticate, rejectDemoWrites } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validate.js';
import { listNotifications, markNotificationsRead } from '../services/notificationService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();
const readSchema = z.object({ upTo: z.string().datetime().transform((v) => new Date(v)) });
const db = (req) => req.app.locals.prisma || getPrismaClient();

// Always the signed-in user's own notifications.
router.use(authenticate, rejectDemoWrites);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: await listNotifications(req.user.id, db(req)) });
  })
);

router.post(
  '/read',
  validateRequest({ body: readSchema }),
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: await markNotificationsRead(req.user.id, req.body.upTo, db(req)) });
  })
);

export default router;
