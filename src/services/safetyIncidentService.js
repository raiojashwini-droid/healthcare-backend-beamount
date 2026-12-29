import { AppError } from '../utils/AppError.js';
import { assertAssignedServiceUserAccess, getAssignedServiceUserFilter } from '../utils/assignmentAccess.js';
import { pickReviewContent } from '../validators/safetyValidators.js';

const NAME = { id: true, firstName: true, lastName: true };
const SERVICE_USER = { ...NAME, referenceCode: true };
const NOTIFICATION_INCLUDE = {
  incident: { select: { id: true, title: true, occurredAt: true } },
  serviceUser: { select: SERVICE_USER },
  createdBy: { select: NAME },
  updatedBy: { select: NAME },
};
const REVIEW_INCLUDE = { updatedBy: { select: NAME }, completedBy: { select: NAME } };

const pageOf = ({ page, limit }, total) => ({ page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) });

async function scope(actor, prisma, { allowNone = false } = {}) {
  const ids = await getAssignedServiceUserFilter(actor, prisma);
  if (ids === null) return {};
  const own = { serviceUserId: { in: ids } };
  return allowNone ? { OR: [own, { serviceUserId: null }] } : own;
}

export async function listSafetyIncidents(query, actor, prisma) {
  const mine = await scope(actor, prisma);
  const contains = { contains: query.search, mode: 'insensitive' };
  const where = {
    AND: [
      mine,
      query.view === 'AWAITING_SIGN_OFF' ? { signedOffAt: null } : {},
      query.view === 'SIGNED_OFF' ? { signedOffAt: { not: null } } : {},
      query.search
        ? { OR: [{ title: contains }, { serviceUser: { firstName: contains } }, { serviceUser: { lastName: contains } }] }
        : {},
    ],
  };
  const [items, total, all, awaiting, toSend, openReviews] = await Promise.all([
    prisma.incidentReport.findMany({
      where,
      select: {
        id: true,
        title: true,
        category: true,
        severity: true,
        status: true,
        occurredAt: true,
        debriefAt: true,
        suDebriefAt: true,
        signedOffAt: true,
        notificationRequired: true,
        signedOffBy: { select: NAME },
        serviceUser: { select: SERVICE_USER },
        notifications: { select: { id: true, type: true, otherType: true, status: true } },
        reviews: { select: { type: true, completedAt: true } },
        restraintForms: { select: { id: true, signedOffAt: true } },
      },
      orderBy: { occurredAt: 'desc' },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.incidentReport.count({ where }),
    prisma.incidentReport.count({ where: mine }),
    prisma.incidentReport.count({ where: { ...mine, signedOffAt: null } }),
    prisma.statutoryNotification.count({
      where: { AND: [await scope(actor, prisma, { allowNone: true }), { status: 'TO_SEND' }] },
    }),
    prisma.incidentReview.count({ where: { completedAt: null, incident: mine } }),
  ]);
  return { items, counts: { all, awaiting, toSend, openReviews }, pagination: pageOf(query, total) };
}

async function loadIncident(id, actor, prisma, include) {
  const incident = await prisma.incidentReport.findUnique({ where: { id }, include });
  if (!incident) throw new AppError('Incident report not found.', 404, 'RECORD_NOT_FOUND');
  await assertAssignedServiceUserAccess(incident.serviceUserId, actor, prisma);
  return incident;
}

export function getSafetyIncident(id, actor, prisma) {
  return loadIncident(id, actor, prisma, {
    serviceUser: { select: SERVICE_USER },
    recordedBy: { select: NAME },
    debriefBy: { select: NAME },
    debriefedStaff: { select: NAME },
    suDebriefBy: { select: NAME },
    signedOffBy: { select: NAME },
    restraintForms: { select: { id: true, signedOffAt: true, recordedById: true } },
    notifications: { include: NOTIFICATION_INCLUDE, orderBy: { createdAt: 'asc' } },
    reviews: { include: REVIEW_INCLUDE, orderBy: { createdAt: 'asc' } },
  });
}

/** Saves a draft of a review, or completes it. Completed reviews are read-only. */
export async function saveIncidentReview(id, type, { content, complete }, actor, prisma) {
  await loadIncident(id, actor, prisma);
  const kept = pickReviewContent(type, content);
  if (complete && !(kept.whatHappened && kept.actions)) {
    throw new AppError('Fill in what happened and the actions before completing the review.', 400, 'REVIEW_INCOMPLETE');
  }
  const data = {
    content: kept,
    updatedById: actor.id,
    ...(complete ? { completedById: actor.id, completedAt: new Date() } : {}),
  };
  const { count } = await prisma.incidentReview.updateMany({ where: { incidentId: id, type, completedAt: null }, data });
  if (count === 0) {
    try {
      await prisma.incidentReview.create({ data: { ...data, incidentId: id, type } });
    } catch (err) {
      if (err?.code !== 'P2002') throw err;
      throw new AppError('This review is already completed and cannot be edited.', 409, 'REVIEW_COMPLETED');
    }
  }
  return prisma.incidentReview.findUnique({
    where: { incidentId_type: { incidentId: id, type } },
    include: REVIEW_INCLUDE,
  });
}

export async function listNotifications(query, actor, prisma) {
  const where = {
    AND: [
      await scope(actor, prisma, { allowNone: true }),
      query.type ? { type: query.type } : {},
      query.status ? { status: query.status } : {},
    ],
  };
  const [items, total] = await Promise.all([
    prisma.statutoryNotification.findMany({
      where,
      include: NOTIFICATION_INCLUDE,
      orderBy: { createdAt: 'desc' },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.statutoryNotification.count({ where }),
  ]);
  return { items, pagination: pageOf(query, total) };
}

const tidy = (data) => ({
  ...data,
  otherType: data.type === 'OTHER' ? data.otherType : null,
  sentOn: data.status === 'TO_SEND' ? null : data.sentOn,
});

export async function createNotification({ incidentId, serviceUserId, ...data }, actor, prisma) {
  // A notification for an incident always belongs to that incident's service user.
  const subject = incidentId ? (await loadIncident(incidentId, actor, prisma)).serviceUserId : serviceUserId || null;
  if (subject && !incidentId) {
    await assertAssignedServiceUserAccess(subject, actor, prisma);
    const found = await prisma.serviceUser.findUnique({ where: { id: subject }, select: { id: true } });
    if (!found) throw new AppError('Service user not found.', 404, 'SERVICE_USER_NOT_FOUND');
  }
  return prisma.statutoryNotification.create({
    data: { ...tidy(data), incidentId: incidentId || null, serviceUserId: subject, createdById: actor.id },
    include: NOTIFICATION_INCLUDE,
  });
}

export async function updateNotification(id, data, actor, prisma) {
  const existing = await prisma.statutoryNotification.findUnique({ where: { id }, select: { serviceUserId: true } });
  if (!existing) throw new AppError('Notification not found.', 404, 'RECORD_NOT_FOUND');
  if (existing.serviceUserId) await assertAssignedServiceUserAccess(existing.serviceUserId, actor, prisma);
  return prisma.statutoryNotification.update({
    where: { id },
    data: { ...tidy(data), updatedById: actor.id },
    include: NOTIFICATION_INCLUDE,
  });
}
