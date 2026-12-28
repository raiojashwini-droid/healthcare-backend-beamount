import { AppError } from '../utils/AppError.js';
import { rethrowIfConflict } from '../utils/staffLinking.js';
import { formatDay } from '../utils/ukTime.js';
import { describeShift, notifyStaff } from './notificationService.js';
import { getShiftTimes, getShortages } from './rotaPlanningService.js';

const SHIFT_INCLUDE = {
  service: { select: { name: true } },
  shiftType: { select: { id: true, name: true, breakMinutes: true } },
  staff: { select: { id: true, firstName: true, lastName: true, jobTitle: true } },
};

function requireDb(prisma) {
  if (!prisma) {
    throw new AppError('Database connection is not configured.', 503, 'DATABASE_UNAVAILABLE');
  }
}

// Services and shift types: switched off rather than deleted, so past rotas keep their names.

export async function getRotaOptions(prisma) {
  requireDb(prisma);
  const [services, shiftTypes, staff, staffing] = await Promise.all([
    prisma.careService.findMany({ orderBy: { name: 'asc' } }),
    prisma.rotaShiftType.findMany({ orderBy: [{ startTime: 'asc' }, { name: 'asc' }] }),
    prisma.staffProfile.findMany({
      where: { employmentStatus: 'ACTIVE' },
      select: { id: true, firstName: true, lastName: true, jobTitle: true, contractedHours: true },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    }),
    prisma.staffingRequirement.findMany(),
  ]);
  return { services, shiftTypes, staff, staffing };
}

async function saveNamed(model, label, id, data) {
  if (id && !(await model.findUnique({ where: { id }, select: { id: true } }))) {
    throw new AppError(`${label} not found.`, 404, 'RECORD_NOT_FOUND');
  }
  try {
    return id ? await model.update({ where: { id }, data }) : await model.create({ data });
  } catch (err) {
    return rethrowIfConflict(err, `A ${label.toLowerCase()} with this name already exists.`, 'DUPLICATE_NAME');
  }
}

export async function saveService(id, data, prisma) {
  requireDb(prisma);
  return saveNamed(prisma.careService, 'Service', id, data);
}

/** Changed times apply to shifts added from now on; shifts already on a rota keep theirs. */
export async function saveShiftType(id, data, prisma) {
  requireDb(prisma);
  return saveNamed(prisma.rotaShiftType, 'Shift type', id, data);
}

/**
 * Locks the staff rows for the rest of the transaction, so shifts, absences, and swaps for the
 * same person are handled one at a time. Always in id order, so two transactions cannot deadlock.
 */
export function lockStaff(tx, staffIds) {
  const ids = staffIds.filter(Boolean);
  return tx.$queryRaw`
    SELECT "firstName", "lastName", "employmentStatus"::text AS status
    FROM "staff_profiles" WHERE id = ANY(${ids}) ORDER BY id FOR UPDATE`;
}

export async function assertStaffCanWork(tx, staffId, { date, startsAt, endsAt }, ignoreShiftIds = []) {
  const [staff] = await lockStaff(tx, [staffId]);
  if (!staff) throw new AppError('Staff member not found.', 404, 'STAFF_NOT_FOUND');
  const name = `${staff.firstName} ${staff.lastName}`;
  if (staff.status !== 'ACTIVE') {
    throw new AppError(`${name} is not active, so cannot be given a shift.`, 409, 'STAFF_NOT_ACTIVE');
  }
  const absence = await tx.rotaRequest.findFirst({
    where: {
      staffId,
      type: { in: ['ANNUAL_LEAVE', 'SICKNESS', 'OTHER_ABSENCE'] },
      status: 'APPROVED',
      startDate: { lte: date },
      endDate: { gte: date },
    },
  });
  if (absence) {
    throw new AppError(`${name} is on leave or absent on ${formatDay(date)}.`, 409, 'STAFF_ABSENT');
  }
  const clash = await tx.shift.findFirst({
    where: {
      staffId,
      startsAt: { lt: endsAt },
      endsAt: { gt: startsAt },
      id: { notIn: ignoreShiftIds },
    },
    include: { service: { select: { name: true } }, shiftType: { select: { name: true } } },
  });
  if (clash) {
    throw new AppError(
      `${name} already has a ${clash.shiftType.name} shift at ${clash.service.name} on ${formatDay(clash.date)} that overlaps.`,
      409,
      'SHIFT_OVERLAP'
    );
  }
}

export async function listShifts({ serviceId, from, to }, prisma) {
  requireDb(prisma);
  const items = await prisma.shift.findMany({
    where: { serviceId, date: { gte: from, lte: to } },
    include: SHIFT_INCLUDE,
    orderBy: [{ startsAt: 'asc' }, { createdAt: 'asc' }],
  });
  return { items, shortages: await getShortages({ serviceId, from, to }, items, prisma) };
}

export async function createShift(data, actorId, prisma) {
  requireDb(prisma);
  return prisma.$transaction(async (tx) => {
    const service = await tx.careService.findUnique({ where: { id: data.serviceId } });
    if (!service) throw new AppError('Service not found.', 404, 'RECORD_NOT_FOUND');
    const { type, startsAt, endsAt } = await getShiftTimes(tx, data.shiftTypeId, data.date);
    if (!service.isActive || !type.isActive) {
      throw new AppError('This service or shift type is switched off.', 400, 'ROTA_OPTION_INACTIVE');
    }
    if (data.staffId) await assertStaffCanWork(tx, data.staffId, { date: data.date, startsAt, endsAt });
    return tx.shift.create({
      data: { ...data, startsAt, endsAt, createdById: actorId },
      include: SHIFT_INCLUDE,
    });
  });
}

/** Tells staff about changes to shifts they can already see. Drafts and past shifts stay quiet. */
async function notifyShiftChange(tx, before, after) {
  if (!before.publishedAt || (after ?? before).endsAt < new Date()) return;
  if (before.staffId !== after?.staffId) {
    await notifyStaff(tx, [before.staffId], `You no longer have this shift: ${describeShift(before)}.`);
    if (after) await notifyStaff(tx, [after.staffId], `You have been given a shift: ${describeShift(after)}.`);
    return;
  }
  const changed = ['shiftTypeId', 'role', 'notes'].some((key) => before[key] !== after[key]);
  if (changed || before.startsAt.getTime() !== after.startsAt.getTime()) {
    await notifyStaff(tx, [after.staffId], `Your shift has changed. It is now ${describeShift(after)}.`);
  }
}

export async function updateShift(id, data, prisma) {
  requireDb(prisma);
  return prisma.$transaction(async (tx) => {
    const existing = await tx.shift.findUnique({ where: { id }, include: SHIFT_INCLUDE });
    if (!existing) throw new AppError('Shift not found.', 404, 'RECORD_NOT_FOUND');

    const date = data.date ?? existing.date;
    const shiftTypeId = data.shiftTypeId ?? existing.shiftTypeId;
    const staffId = data.staffId !== undefined ? data.staffId : existing.staffId;
    const timeChanged =
      shiftTypeId !== existing.shiftTypeId || date.getTime() !== existing.date.getTime();

    let times = { startsAt: existing.startsAt, endsAt: existing.endsAt };
    if (timeChanged) {
      const { startsAt, endsAt } = await getShiftTimes(tx, shiftTypeId, date);
      times = { startsAt, endsAt };
    }
    if (staffId && (timeChanged || staffId !== existing.staffId)) {
      await assertStaffCanWork(tx, staffId, { date, ...times }, [id]);
    }
    const updated = await tx.shift.update({ where: { id }, data: { ...data, ...times }, include: SHIFT_INCLUDE });
    await notifyShiftChange(tx, existing, updated);
    return updated;
  });
}

export async function deleteShift(id, prisma) {
  requireDb(prisma);
  return prisma.$transaction(async (tx) => {
    const existing = await tx.shift.findUnique({ where: { id }, include: SHIFT_INCLUDE });
    if (!existing) throw new AppError('Shift not found.', 404, 'RECORD_NOT_FOUND');
    await tx.shift.delete({ where: { id } });
    await notifyShiftChange(tx, existing, null);
    return { deletedId: id };
  });
}

export async function publishRota({ serviceId, from, to }, prisma) {
  requireDb(prisma);
  return prisma.$transaction(async (tx) => {
    const published = await tx.shift.updateManyAndReturn({
      where: { serviceId, date: { gte: from, lte: to }, publishedAt: null },
      data: { publishedAt: new Date() },
      select: { staffId: true, endsAt: true, service: { select: { name: true } } },
    });
    const upcoming = published.filter((s) => s.staffId && s.endsAt > new Date());
    if (upcoming.length) {
      await notifyStaff(
        tx,
        [...new Set(upcoming.map((s) => s.staffId))],
        `The rota for ${upcoming[0].service.name}, ${formatDay(from)} to ${formatDay(to)}, has been published. You have new shifts.`
      );
    }
    return { published: published.length };
  });
}

/** Published shifts of the signed-in staff member only. */
export async function getMyRota({ from, to }, userId, prisma) {
  requireDb(prisma);
  const staff = await prisma.staffProfile.findUnique({ where: { userId }, select: { id: true } });
  if (!staff) return { linked: false, items: [] };
  const items = await prisma.shift.findMany({
    where: { staffId: staff.id, date: { gte: from, lte: to }, publishedAt: { not: null } },
    select: {
      id: true,
      date: true,
      startsAt: true,
      endsAt: true,
      role: true,
      notes: true,
      service: { select: { name: true } },
      shiftType: { select: { name: true, breakMinutes: true } },
    },
    orderBy: { startsAt: 'asc' },
  });
  return { linked: true, items };
}
