import { getPrismaClient } from '../config/prisma.js';
import * as restraints from '../services/restraintService.js';
import * as safety from '../services/safetyIncidentService.js';
import * as spotChecks from '../services/spotCheckService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const prisma = getPrismaClient();
const send = (res, data, status = 200) => res.status(status).json({ success: true, data });

export const getStaffOptions = asyncHandler(async (_req, res) => {
  send(res, { items: await restraints.listStaffOptions(prisma) });
});
export const getRestraintForms = asyncHandler(async (req, res) => {
  send(res, { items: await restraints.listRestraintForms(req.params.id, req.user, prisma) });
});
export const postRestraintForm = asyncHandler(async (req, res) => {
  send(res, { item: await restraints.createRestraintForm(req.params.id, req.body, req.user, prisma) }, 201);
});
export const postRestraintSignOff = asyncHandler(async (req, res) => {
  send(res, { item: await restraints.signOffRestraintForm(req.params.id, req.body, req.user, prisma) });
});

export const getSpotChecks = asyncHandler(async (req, res) => {
  send(res, { items: await spotChecks.listSpotChecks(req.query.serviceUserId, req.user, prisma) });
});
export const postSpotCheck = asyncHandler(async (req, res) => {
  send(res, { item: await spotChecks.createSpotCheck(req.body, req.user, prisma) }, 201);
});
export const putSpotCheck = asyncHandler(async (req, res) => {
  send(res, { item: await spotChecks.updateSpotCheck(req.params.id, req.body, req.user, prisma) });
});

export const getSafetyIncidents = asyncHandler(async (req, res) => {
  send(res, await safety.listSafetyIncidents(req.query, req.user, prisma));
});
export const getSafetyIncident = asyncHandler(async (req, res) => {
  send(res, { item: await safety.getSafetyIncident(req.params.id, req.user, prisma) });
});
export const putIncidentReview = asyncHandler(async (req, res) => {
  send(res, { item: await safety.saveIncidentReview(req.params.id, req.params.type, req.body, req.user, prisma) });
});
export const getNotifications = asyncHandler(async (req, res) => {
  send(res, await safety.listNotifications(req.query, req.user, prisma));
});
export const postNotification = asyncHandler(async (req, res) => {
  send(res, { item: await safety.createNotification(req.body, req.user, prisma) }, 201);
});
export const putNotification = asyncHandler(async (req, res) => {
  send(res, { item: await safety.updateNotification(req.params.id, req.body, req.user, prisma) });
});
