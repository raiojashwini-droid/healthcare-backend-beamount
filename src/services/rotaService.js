import { AppError } from '../utils/AppError.js';
import { rethrowIfConflict } from '../utils/staffLinking.js';
import { ukDateTime } from '../utils/ukTime.js';

const SHIFT_INCLUDE = {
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
  const [services, shiftTypes, staff] = await Promise.all([
    prisma.careService.findMany({ orderBy: { name: 'asc' } }),
    prisma.rotaShiftType.findMany({ orderBy: [{ startTime: 'asc' }, { name: 'asc' }] }),
    prisma.staffProfile.findMany({
      where: { employmentStatus: 'ACTIVE' },
      select: { id: true, firstName: true, lastName: true, jobTitle: true, contractedHours: true },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    }),
  ]);
  return { services, shiftTypes, staff };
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

async function getShiftTimes(tx, shiftTypeId, date) {
  const type = await tx.rotaShiftType.findUnique({ where: { id: shiftTypeId } });
  if (!type) throw new AppError('Shift type not found.', 404, 'RECORD_NOT_FOUND');
  const nextDay = type.endTime <= type.startTime ? 1 : 0;
  return {
    type,
    startsAt: ukDateTime(date, type.startTime),
    endsAt: ukDateTime(date, type.endTime, nextDay),
  };
}

async function assertStaffCanWork(tx, staffId, { startsAt, endsAt }, ignoreShiftId) {
  // Locked so two managers cannot give the same person overlapping shifts at the same moment.
  const [staff] = await tx.$queryRaw`
    SELECT "firstName", "lastName", "employmentStatus"::text AS status
    FROM "staff_profiles" WHERE id = ${staffId} FOR UPDATE`;
  if (!staff) throw new AppError('Staff member not found.', 404, 'STAFF_NOT_FOUND');
  const name = `${staff.firstName} ${staff.lastName}`;
  if (staff.status !== 'ACTIVE') {
    throw new AppError(`${name} is not active, so cannot be given a shift.`, 409, 'STAFF_NOT_ACTIVE');
  }
  const clash = await tx.shift.findFirst({
    where: {
      staffId,
      startsAt: { lt: endsAt },
      endsAt: { gt: startsAt },
      ...(ignoreShiftId ? { id: { not: ignoreShiftId } } : {}),
    },
    include: { service: { select: { name: true } }, shiftType: { select: { name: true } } },
  });
  if (clash) {
    throw new AppError(
      `${name} already has a ${clash.shiftType.name} shift at ${clash.service.name} on ${clash.date
        .toISOString()
        .slice(0, 10)} that overlaps.`,
      409,
      'SHIFT_OVERLAP'
    );
  }
}

export async function listShifts({ serviceId, from, to }, prisma) {
  requireDb(prisma);
  return prisma.shift.findMany({
    where: { serviceId, date: { gte: from, lte: to } },
    include: SHIFT_INCLUDE,
    orderBy: [{ startsAt: 'asc' }, { createdAt: 'asc' }],
  });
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
    if (data.staffId) await assertStaffCanWork(tx, data.staffId, { startsAt, endsAt });
    return tx.shift.create({
      data: { ...data, startsAt, endsAt, createdById: actorId },
      include: SHIFT_INCLUDE,
    });
  });
}

export async function updateShift(id, data, prisma) {
  requireDb(prisma);
  return prisma.$transaction(async (tx) => {
    const existing = await tx.shift.findUnique({ where: { id } });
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
      await assertStaffCanWork(tx, staffId, times, id);
    }
    return tx.shift.update({ where: { id }, data: { ...data, ...times }, include: SHIFT_INCLUDE });
  });
}

export async function deleteShift(id, prisma) {
  requireDb(prisma);
  const { count } = await prisma.shift.deleteMany({ where: { id } });
  if (count === 0) throw new AppError('Shift not found.', 404, 'RECORD_NOT_FOUND');
  return { deletedId: id };
}

export async function publishRota({ serviceId, from, to }, prisma) {
  requireDb(prisma);
  const { count } = await prisma.shift.updateMany({
    where: { serviceId, date: { gte: from, lte: to }, publishedAt: null },
    data: { publishedAt: new Date() },
  });
  return { published: count };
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
