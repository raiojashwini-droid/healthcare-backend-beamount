import { getPrismaClient } from '../config/prisma.js';
import * as planning from '../services/rotaPlanningService.js';
import * as requests from '../services/rotaRequestService.js';
import * as rotaService from '../services/rotaService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const handle = (run, status = 200) =>
  asyncHandler(async (req, res) => {
    const data = await run(req, req.app.locals.prisma || getPrismaClient());
    res.status(status).json({ success: true, data });
  });

export const getOptions = handle((_req, db) => rotaService.getRotaOptions(db));
export const postService = handle(async (req, db) => ({ item: await rotaService.saveService(null, req.body, db) }), 201);
export const patchService = handle(async (req, db) => ({ item: await rotaService.saveService(req.params.id, req.body, db) }));
export const postShiftType = handle(async (req, db) => ({ item: await rotaService.saveShiftType(null, req.body, db) }), 201);
export const patchShiftType = handle(async (req, db) => ({ item: await rotaService.saveShiftType(req.params.id, req.body, db) }));
export const getShifts = handle((req, db) => rotaService.listShifts(req.query, db));
export const postShift = handle(async (req, db) => ({ item: await rotaService.createShift(req.body, req.user.id, db) }), 201);
export const patchShift = handle(async (req, db) => ({ item: await rotaService.updateShift(req.params.id, req.body, db) }));
export const removeShift = handle((req, db) => rotaService.deleteShift(req.params.id, db));
export const postPublish = handle((req, db) => rotaService.publishRota(req.body, db));
export const getMine = handle((req, db) => rotaService.getMyRota(req.query, req.user.id, db));
export const putStaffing = handle(async (req, db) => ({ items: await planning.saveStaffing(req.params.id, req.body.items, db) }));
export const getStaffCheck = handle(async (req, db) => ({ items: await planning.getStaffCheck(req.query, db) }));
export const getDashboard = handle((req, db) => planning.getRotaDashboard(req.query, db));

export const getMyRequests = handle((req, db) => requests.listMyRequests(req.user.id, db));
export const getSwapOptions = handle(async (req, db) => ({ items: await requests.getSwapOptions(req.user.id, db) }));
export const postMyRequest = handle(async (req, db) => ({ item: await requests.createMyRequest(req.user.id, req.body, db) }), 201);
export const postCancelMyRequest = handle(async (req, db) => ({ item: await requests.cancelMyRequest(req.user.id, req.params.id, db) }));
export const getRequests = handle(async (req, db) => ({ items: await requests.listRequests(req.query, db) }));
export const postAbsence = handle((req, db) => requests.recordAbsence(req.body, req.user.id, db), 201);
export const patchRequest = handle((req, db) => requests.decideRequest(req.params.id, req.body, req.user.id, db));
