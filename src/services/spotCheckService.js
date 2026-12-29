import { AppError } from '../utils/AppError.js';
import { assertAssignedServiceUserAccess } from '../utils/assignmentAccess.js';
import { assertStaffExist } from './restraintService.js';

const NAME = { id: true, firstName: true, lastName: true };
const INCLUDE = {
  careStaff: { select: NAME, orderBy: { firstName: 'asc' } },
  createdBy: { select: NAME },
  updatedBy: { select: NAME },
};

const refs = (ids) => ids.map((id) => ({ id }));

export async function listSpotChecks(serviceUserId, actor, prisma) {
  await assertAssignedServiceUserAccess(serviceUserId, actor, prisma);
  return prisma.spotCheck.findMany({
    where: { serviceUserId },
    include: INCLUDE,
    orderBy: [{ visitDate: 'desc' }, { arrivalTime: 'desc' }, { createdAt: 'desc' }],
  });
}

export async function createSpotCheck({ careStaffIds, ...data }, actor, prisma) {
  await assertAssignedServiceUserAccess(data.serviceUserId, actor, prisma);
  const serviceUser = await prisma.serviceUser.findUnique({ where: { id: data.serviceUserId }, select: { status: true } });
  if (!serviceUser) throw new AppError('Service user not found.', 404, 'SERVICE_USER_NOT_FOUND');
  if (serviceUser.status === 'ARCHIVED') {
    throw new AppError('Cannot record new entries for an archived service user.', 400, 'SERVICE_USER_ARCHIVED');
  }
  await assertStaffExist(careStaffIds, prisma);
  return prisma.spotCheck.create({
    data: { ...data, createdById: actor.id, careStaff: { connect: refs(careStaffIds) } },
    include: INCLUDE,
  });
}

export async function updateSpotCheck(id, { careStaffIds, ...data }, actor, prisma) {
  const existing = await prisma.spotCheck.findUnique({ where: { id }, select: { serviceUserId: true } });
  if (!existing) throw new AppError('Spot check not found.', 404, 'RECORD_NOT_FOUND');
  await assertAssignedServiceUserAccess(existing.serviceUserId, actor, prisma);
  await assertStaffExist(careStaffIds, prisma);
  return prisma.spotCheck.update({
    where: { id },
    data: { ...data, updatedById: actor.id, careStaff: { set: refs(careStaffIds) } },
    include: INCLUDE,
  });
}
