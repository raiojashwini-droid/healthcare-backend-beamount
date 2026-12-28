import { AppError } from '../utils/AppError.js';
import { addDays, findShortages, findTrainingGaps, shiftHours, sumWeek, weekday, weekOf } from '../utils/rotaMath.js';
import { ukDateTime } from '../utils/ukTime.js';

const ABSENCE_TYPES = ['ANNUAL_LEAVE', 'SICKNESS', 'OTHER_ABSENCE'];
const HOURS_TYPE = { select: { breakMinutes: true, countsTowardHours: true } };

export async function getShiftTimes(tx, shiftTypeId, date) {
  const type = await tx.rotaShiftType.findUnique({ where: { id: shiftTypeId } });
  if (!type) throw new AppError('Shift type not found.', 404, 'RECORD_NOT_FOUND');
  const nextDay = type.endTime <= type.startTime ? 1 : 0;
  return {
    type,
    startsAt: ukDateTime(date, type.startTime),
    endsAt: ukDateTime(date, type.endTime, nextDay),
  };
}

const coversDay = (request, date, shiftTypeId) =>
  request.startDate <= date &&
  request.endDate >= date &&
  (request.weekdays.length === 0 || request.weekdays.includes(weekday(date))) &&
  (!request.shiftTypeId || request.shiftTypeId === shiftTypeId);

/**
 * What a manager should know about each person before giving them this shift.
 * `blocked` stops the shift from being saved; `warnings` are for the manager to judge.
 */
export async function checkStaffForShift({ date, type, startsAt, endsAt }, { ignoreShiftIds = [], staffIds } = {}, prisma) {
  const week = weekOf(date);
  const [staff, courses] = await Promise.all([
    prisma.staffProfile.findMany({
      where: { employmentStatus: 'ACTIVE', ...(staffIds ? { id: { in: staffIds } } : {}) },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        jobTitle: true,
        contractedHours: true,
        trainingRecords: { select: { courseId: true, status: true, completedDate: true, expiryDate: true } },
        rotaRequests: {
          where: { type: { not: 'SWAP' }, status: { in: ['PENDING', 'APPROVED'] }, startDate: { lte: date }, endDate: { gte: date } },
          select: { type: true, status: true, startDate: true, endDate: true, weekdays: true, shiftTypeId: true },
        },
        shifts: {
          // One day wider than the week, so a night shift from the Sunday before is seen as an overlap.
          where: { id: { notIn: ignoreShiftIds }, date: { gte: addDays(week.from, -1), lte: addDays(week.to, 1) } },
          select: { date: true, startsAt: true, endsAt: true, shiftType: HOURS_TYPE },
        },
      },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    }),
    prisma.trainingCourse.findMany({
      where: { isActive: true, isMandatory: true },
      select: { id: true, title: true, validityMonths: true },
      orderBy: { title: 'asc' },
    }),
  ]);

  return staff.map(({ trainingRecords, rotaRequests, shifts, ...person }) => {
    const requests = rotaRequests.filter((r) => coversDay(r, date, type.id));
    const has = (t, status = 'APPROVED') => requests.some((r) => r.type === t && r.status === status);
    const warnings = [];

    let blocked = null;
    if (requests.some((r) => ABSENCE_TYPES.includes(r.type) && r.status === 'APPROVED')) blocked = 'On leave or absent';
    else if (shifts.some((s) => s.startsAt < endsAt && s.endsAt > startsAt)) blocked = 'Already on a shift at this time';

    if (requests.some((r) => ABSENCE_TYPES.includes(r.type) && r.status === 'PENDING')) {
      warnings.push('Has asked for leave on this day');
    }
    if (has('UNAVAILABLE')) warnings.push('Said they cannot work');

    const gaps = findTrainingGaps(courses, trainingRecords, date);
    if (gaps.length) warnings.push(`Training not up to date: ${gaps.join(', ')}`);

    const inWeek = shifts.filter((s) => s.date >= week.from && s.date <= week.to);
    const hours = sumWeek([...inWeek, { startsAt, endsAt, shiftType: type }], person.contractedHours);
    if (type.countsTowardHours && hours.overtime > 0) {
      warnings.push(`${hours.overtime} hours over contract this week`);
    }

    return {
      ...person,
      blocked,
      warnings,
      preference: has('PREFERRED') ? 'PREFERRED' : has('AVAILABLE') ? 'AVAILABLE' : null,
      weekHours: hours.counted,
    };
  });
}

export async function getStaffCheck({ date, shiftTypeId, shiftId }, prisma) {
  let shift = null;
  if (shiftId) shift = await prisma.shift.findUnique({ where: { id: shiftId } });
  const times = await getShiftTimes(prisma, shiftTypeId, date);
  // A saved shift keeps its own times unless its day or type is being changed.
  if (shift && shift.shiftTypeId === shiftTypeId && shift.date.getTime() === date.getTime()) {
    times.startsAt = shift.startsAt;
    times.endsAt = shift.endsAt;
  }
  return checkStaffForShift({ date, ...times }, { ignoreShiftIds: shift ? [shift.id] : [] }, prisma);
}

const activeRequirements = (prisma, serviceId) =>
  prisma.staffingRequirement.findMany({
    where: { ...(serviceId ? { serviceId } : {}), service: { isActive: true }, shiftType: { isActive: true } },
    include: { service: { select: { name: true } }, shiftType: { select: { name: true } } },
    orderBy: [{ service: { name: 'asc' } }, { shiftType: { startTime: 'asc' } }],
  });

export async function getShortages({ serviceId, from, to }, shifts, prisma) {
  return findShortages({ from, to, shifts, requirements: await activeRequirements(prisma, serviceId) });
}

export async function saveStaffing(serviceId, items, prisma) {
  const [service, types] = await Promise.all([
    prisma.careService.findUnique({ where: { id: serviceId }, select: { id: true } }),
    prisma.rotaShiftType.count({ where: { id: { in: items.map((i) => i.shiftTypeId) } } }),
  ]);
  if (!service || types !== new Set(items.map((i) => i.shiftTypeId)).size) {
    throw new AppError('Service or shift type not found.', 404, 'RECORD_NOT_FOUND');
  }
  await prisma.$transaction(
    items.map(({ shiftTypeId, minStaff }) =>
      minStaff === 0
        ? prisma.staffingRequirement.deleteMany({ where: { serviceId, shiftTypeId } })
        : prisma.staffingRequirement.upsert({
            where: { serviceId_shiftTypeId: { serviceId, shiftTypeId } },
            create: { serviceId, shiftTypeId, minStaff },
            update: { minStaff },
          })
    )
  );
  return prisma.staffingRequirement.findMany({ where: { serviceId } });
}

/** One Monday to Sunday week across every service. Drafts are included, as managers plan with them. */
export async function getRotaDashboard({ date }, prisma) {
  const { from, to } = weekOf(date);
  const days = { gte: from, lte: to };
  const [services, shifts, requirements, absences, staff, pendingRequests] = await Promise.all([
    prisma.careService.findMany({ orderBy: { name: 'asc' } }),
    prisma.shift.findMany({
      where: { date: days },
      include: { service: { select: { name: true } }, shiftType: { select: { name: true, ...HOURS_TYPE.select } } },
      orderBy: { startsAt: 'asc' },
    }),
    activeRequirements(prisma),
    prisma.rotaRequest.findMany({
      where: { type: { in: ABSENCE_TYPES }, status: 'APPROVED', startDate: { lte: to }, endDate: { gte: from } },
      select: { id: true, type: true, startDate: true, endDate: true, staff: { select: { firstName: true, lastName: true } } },
      orderBy: { startDate: 'asc' },
    }),
    prisma.staffProfile.findMany({
      where: { OR: [{ employmentStatus: 'ACTIVE' }, { shifts: { some: { date: days } } }] },
      select: { id: true, firstName: true, lastName: true, contractedHours: true },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    }),
    prisma.rotaRequest.count({ where: { status: 'PENDING' } }),
  ]);

  const shortages = findShortages({ from, to, requirements, shifts });
  const gaps = shifts.filter((s) => !s.staffId);
  const hours = staff.map((s) => ({
    ...s,
    ...sumWeek(shifts.filter((x) => x.staffId === s.id), s.contractedHours),
  }));

  return {
    from,
    to,
    totals: {
      shifts: shifts.length,
      unfilled: gaps.length,
      shortages: shortages.length,
      absences: absences.length,
      overtime: Math.round(hours.reduce((sum, h) => sum + h.overtime, 0) * 100) / 100,
      pendingRequests,
    },
    services: services
      .map(({ id, name, isActive }) => {
        const own = shifts.filter((s) => s.serviceId === id);
        const unfilled = own.filter((s) => !s.staffId).length;
        return {
          id,
          name,
          isActive,
          shifts: own.length,
          filled: own.length - unfilled,
          unfilled,
          hours: Math.round(own.filter((s) => s.staffId).reduce((sum, s) => sum + shiftHours(s), 0) * 100) / 100,
          shortages: shortages.filter((s) => s.serviceId === id).length,
        };
      })
      .filter((s) => s.isActive || s.shifts > 0),
    gaps: gaps.map((s) => ({
      id: s.id,
      date: s.date,
      startsAt: s.startsAt,
      endsAt: s.endsAt,
      serviceId: s.serviceId,
      service: s.service.name,
      shiftType: s.shiftType.name,
      role: s.role,
    })),
    shortages,
    absences,
    hours,
  };
}
