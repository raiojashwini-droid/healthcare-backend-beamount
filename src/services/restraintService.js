import { AppError } from '../utils/AppError.js';
import { assertAssignedServiceUserAccess } from '../utils/assignmentAccess.js';

const NAME = { id: true, firstName: true, lastName: true };
const INCLUDE = {
  recordedBy: { select: NAME },
  signedOffBy: { select: NAME },
  otherStaff: { select: NAME, orderBy: { firstName: 'asc' } },
};

const canReview = (actor) => Boolean(actor?.permissions?.includes('care_plans:review'));

async function loadIncident(id, actor, prisma) {
  const incident = await prisma.incidentReport.findUnique({
    where: { id },
    select: { id: true, serviceUserId: true, signedOffAt: true },
  });
  if (!incident) throw new AppError('Incident report not found.', 404, 'RECORD_NOT_FOUND');
  await assertAssignedServiceUserAccess(incident.serviceUserId, actor, prisma);
  return incident;
}

/** Statements must be written independently, so staff who cannot sign off only see their own forms. */
export async function listRestraintForms(incidentId, actor, prisma) {
  await loadIncident(incidentId, actor, prisma);
  return prisma.restraintForm.findMany({
    where: { incidentId, ...(canReview(actor) ? {} : { recordedById: actor.id }) },
    include: INCLUDE,
    orderBy: { createdAt: 'asc' },
  });
}

/** Checks the linked staff and returns the row to save, without its incident. */
export async function restraintFormData({ otherStaffIds, ...data }, actor, prisma) {
  await assertStaffExist(otherStaffIds, prisma);
  return { ...data, recordedById: actor.id, otherStaff: { connect: otherStaffIds.map((id) => ({ id })) } };
}

export async function createRestraintForm(incidentId, data, actor, prisma) {
  const incident = await loadIncident(incidentId, actor, prisma);
  if (incident.signedOffAt) {
    throw new AppError('Signed-off incidents are read-only and cannot be edited.', 409, 'INCIDENT_SIGNED_OFF');
  }
  return prisma.restraintForm.create({
    data: { ...(await restraintFormData(data, actor, prisma)), incidentId },
    include: INCLUDE,
  });
}

export async function signOffRestraintForm(id, { signOffComments }, actor, prisma) {
  const form = await prisma.restraintForm.findUnique({ where: { id }, select: { incidentId: true } });
  if (!form) throw new AppError('Restraint form not found.', 404, 'RECORD_NOT_FOUND');
  await loadIncident(form.incidentId, actor, prisma);
  const { count } = await prisma.restraintForm.updateMany({
    where: { id, signedOffAt: null },
    data: { signOffComments, signedOffById: actor.id, signedOffAt: new Date() },
  });
  if (count === 0) throw new AppError('This restraint form is already signed off.', 409, 'RESTRAINT_SIGNED_OFF');
  return prisma.restraintForm.findUnique({ where: { id }, include: INCLUDE });
}

export async function assertStaffExist(ids, prisma) {
  if (!ids?.length) return;
  const found = await prisma.staffProfile.count({ where: { id: { in: ids } } });
  if (found !== ids.length) throw new AppError('Staff member not found.', 400, 'STAFF_NOT_FOUND');
}

/** Names only, for linking staff on care forms. */
export function listStaffOptions(prisma) {
  return prisma.staffProfile.findMany({
    where: { employmentStatus: { not: 'TERMINATED' } },
    select: { ...NAME, jobTitle: true },
    orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
  });
}
