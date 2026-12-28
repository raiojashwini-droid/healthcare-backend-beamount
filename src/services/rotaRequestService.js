import { AppError } from '../utils/AppError.js';
import { addDays } from '../utils/rotaMath.js';
import { formatDay } from '../utils/ukTime.js';
import { describeShift, notifyStaff } from './notificationService.js';
import { checkStaffForShift } from './rotaPlanningService.js';
import { assertStaffCanWork, lockStaff } from './rotaService.js';

const AVAILABILITY = ['AVAILABLE', 'PREFERRED', 'UNAVAILABLE'];
const ABSENCES = ['ANNUAL_LEAVE', 'SICKNESS', 'OTHER_ABSENCE'];
const TYPE_NAMES = { ANNUAL_LEAVE: 'annual leave', SICKNESS: 'sickness', OTHER_ABSENCE: 'absence' };
const SWAP_DAYS = 42;

const PERSON = { select: { id: true, firstName: true, lastName: true } };
const SHIFT = {
  select: {
    id: true,
    date: true,
    startsAt: true,
    endsAt: true,
    staffId: true,
    serviceId: true,
    shiftTypeId: true,
    publishedAt: true,
    service: { select: { name: true } },
    shiftType: { select: { id: true, name: true, breakMinutes: true, countsTowardHours: true } },
  },
};
const REQUEST_INCLUDE = {
  staff: PERSON,
  withStaff: PERSON,
  shiftType: { select: { id: true, name: true } },
  shift: SHIFT,
  returnShift: SHIFT,
  decidedBy: { select: { firstName: true, lastName: true } },
};

const fullName = (p) => `${p.firstName} ${p.lastName}`;
const describeDates = (r) =>
  r.startDate.getTime() === r.endDate.getTime()
    ? formatDay(r.startDate)
    : `${formatDay(r.startDate)} to ${formatDay(r.endDate)}`;

async function getOwnStaff(userId, prisma) {
  const staff = await prisma.staffProfile.findUnique({ where: { userId }, ...PERSON });
  if (!staff) throw new AppError('Your login is not linked to a staff record.', 403, 'STAFF_NOT_LINKED');
  return staff;
}

async function assertNoSameAbsence(tx, staffId, { type, startDate, endDate }) {
  const same = await tx.rotaRequest.findFirst({
    where: {
      staffId,
      type,
      status: { in: ['PENDING', 'APPROVED'] },
      startDate: { lte: endDate },
      endDate: { gte: startDate },
    },
  });
  if (same) {
    throw new AppError(`There is already a ${TYPE_NAMES[type]} request for ${describeDates(same)}.`, 409, 'ABSENCE_OVERLAP');
  }
}

/** Someone who is away cannot work, so their shifts go back to unfilled for the manager to cover. */
async function freeShifts(tx, { staffId, startDate, endDate }) {
  const { count } = await tx.shift.updateMany({
    where: { staffId, date: { gte: startDate, lte: endDate } },
    data: { staffId: null },
  });
  return count;
}

// ---- Staff: own requests only

export async function listMyRequests(userId, prisma) {
  const staff = await prisma.staffProfile.findUnique({ where: { userId }, select: { id: true } });
  if (!staff) return { linked: false, items: [], shiftTypes: [] };
  const [items, shiftTypes] = await Promise.all([
    prisma.rotaRequest.findMany({
      where: { staffId: staff.id },
      include: REQUEST_INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
    prisma.rotaShiftType.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { startTime: 'asc' } }),
  ]);
  return { linked: true, items, shiftTypes };
}

/** Colleagues and the published shifts they could give in exchange. */
export async function getSwapOptions(userId, prisma) {
  const me = await getOwnStaff(userId, prisma);
  const now = new Date();
  return prisma.staffProfile.findMany({
    where: { employmentStatus: 'ACTIVE', id: { not: me.id } },
    select: {
      ...PERSON.select,
      shifts: {
        where: { publishedAt: { not: null }, startsAt: { gt: now, lt: addDays(now, SWAP_DAYS) } },
        select: { id: true, date: true, startsAt: true, endsAt: true, service: SHIFT.select.service, shiftType: { select: { name: true } } },
        orderBy: { startsAt: 'asc' },
      },
    },
    orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
  });
}

async function getSwapShift(tx, id, staffId, message) {
  const shift = await tx.shift.findUnique({ where: { id }, ...SHIFT });
  if (!shift || shift.staffId !== staffId || !shift.publishedAt || shift.startsAt <= new Date()) {
    throw new AppError(message, 409, 'SWAP_NOT_POSSIBLE');
  }
  return shift;
}

async function createSwap(staff, { shiftId, withStaffId, returnShiftId, notes }, tx) {
  const shift = await getSwapShift(tx, shiftId, staff.id, 'You can only swap your own upcoming published shifts.');
  const colleague = await tx.staffProfile.findUnique({ where: { id: withStaffId }, select: { employmentStatus: true } });
  if (withStaffId === staff.id || colleague?.employmentStatus !== 'ACTIVE') {
    throw new AppError('Please choose another active staff member.', 400, 'SWAP_NOT_POSSIBLE');
  }
  if (returnShiftId) {
    await getSwapShift(tx, returnShiftId, withStaffId, 'That shift is no longer available to swap.');
  }
  if (await tx.rotaRequest.findFirst({ where: { shiftId, status: 'PENDING' } })) {
    throw new AppError('You have already asked to swap this shift.', 409, 'SWAP_ALREADY_REQUESTED');
  }
  const request = await tx.rotaRequest.create({
    data: {
      staffId: staff.id,
      type: 'SWAP',
      startDate: shift.date,
      endDate: shift.date,
      shiftId,
      withStaffId,
      returnShiftId: returnShiftId ?? null,
      notes,
    },
    include: REQUEST_INCLUDE,
  });
  const exchange = request.returnShift ? ` in exchange for your ${describeShift(request.returnShift)}` : '';
  await notifyStaff(
    tx,
    [withStaffId],
    `${fullName(staff)} has asked for you to take their ${describeShift(shift)}${exchange}. A manager will decide.`
  );
  return request;
}

export async function createMyRequest(userId, data, prisma) {
  const staff = await getOwnStaff(userId, prisma);
  return prisma.$transaction(async (tx) => {
    await lockStaff(tx, [staff.id]);
    if (data.type === 'SWAP') return createSwap(staff, data, tx);
    if (ABSENCES.includes(data.type)) await assertNoSameAbsence(tx, staff.id, data);
    if (data.shiftTypeId && !(await tx.rotaShiftType.findUnique({ where: { id: data.shiftTypeId } }))) {
      throw new AppError('Shift type not found.', 404, 'RECORD_NOT_FOUND');
    }
    return tx.rotaRequest.create({
      data: { ...data, staffId: staff.id, status: AVAILABILITY.includes(data.type) ? 'APPROVED' : 'PENDING' },
      include: REQUEST_INCLUDE,
    });
  });
}

export async function cancelMyRequest(userId, id, prisma) {
  const staff = await getOwnStaff(userId, prisma);
  const { count } = await prisma.rotaRequest.updateMany({
    where: { id, staffId: staff.id, OR: [{ status: 'PENDING' }, { type: { in: AVAILABILITY }, status: 'APPROVED' }] },
    data: { status: 'CANCELLED' },
  });
  if (count === 0) {
    throw new AppError('This request can no longer be cancelled. Please speak to your manager.', 409, 'REQUEST_CLOSED');
  }
  return prisma.rotaRequest.findUnique({ where: { id }, include: REQUEST_INCLUDE });
}

// ---- Managers

const VIEWS = {
  pending: { status: 'PENDING' },
  absences: { type: { in: ABSENCES }, status: { not: 'PENDING' } },
  swaps: { type: 'SWAP', status: { not: 'PENDING' } },
  availability: { type: { in: AVAILABILITY }, status: 'APPROVED' },
};

/** Problems with a swap, so the manager sees them before approving. */
async function getSwapWarnings(request, prisma) {
  const { shift, returnShift } = request;
  const ignoreShiftIds = [shift.id, returnShift?.id].filter(Boolean);
  const moves = [[request.withStaff, shift], ...(returnShift ? [[request.staff, returnShift]] : [])];
  const checks = await Promise.all(
    moves.map(async ([person, target]) => {
      const [check] = await checkStaffForShift(
        { date: target.date, type: target.shiftType, startsAt: target.startsAt, endsAt: target.endsAt },
        { ignoreShiftIds, staffIds: [person.id] },
        prisma
      );
      const problems = check ? [check.blocked, ...check.warnings].filter(Boolean) : ['Not an active staff member'];
      return problems.map((p) => `${fullName(person)}: ${p}`);
    })
  );
  return checks.flat();
}

export async function listRequests({ view }, prisma) {
  const items = await prisma.rotaRequest.findMany({
    where: VIEWS[view],
    include: REQUEST_INCLUDE,
    orderBy: view === 'pending' ? { createdAt: 'asc' } : { startDate: 'desc' },
    take: 200,
  });
  if (view !== 'pending') return items;
  return Promise.all(
    items.map(async (item) => {
      if (item.type === 'SWAP') return { ...item, warnings: await getSwapWarnings(item, prisma) };
      const count = await prisma.shift.count({
        where: { staffId: item.staffId, date: { gte: item.startDate, lte: item.endDate } },
      });
      return { ...item, warnings: count ? [`On ${count} ${count === 1 ? 'shift' : 'shifts'} in this time. Approving makes them unfilled.`] : [] };
    })
  );
}

/** For example when someone phones in sick. Needs no further approval. */
export async function recordAbsence(data, actorId, prisma) {
  return prisma.$transaction(async (tx) => {
    const [staff] = await lockStaff(tx, [data.staffId]);
    if (!staff) throw new AppError('Staff member not found.', 404, 'STAFF_NOT_FOUND');
    await assertNoSameAbsence(tx, data.staffId, data);
    const item = await tx.rotaRequest.create({
      data: { ...data, status: 'APPROVED', decidedById: actorId, decidedAt: new Date() },
      include: REQUEST_INCLUDE,
    });
    const freed = await freeShifts(tx, item);
    await notifyStaff(tx, [item.staffId], `Your ${TYPE_NAMES[item.type]} for ${describeDates(item)} has been recorded.`);
    return { item, freed };
  });
}

async function applySwap(tx, request) {
  const changed = 'The rota has changed since this swap was requested. Please decline it.';
  const shift = await getSwapShift(tx, request.shiftId, request.staffId, changed);
  const back = request.returnShiftId
    ? await getSwapShift(tx, request.returnShiftId, request.withStaffId, changed)
    : null;
  const ignore = [shift.id, back?.id].filter(Boolean);
  await assertStaffCanWork(tx, request.withStaffId, shift, ignore);
  if (back) await assertStaffCanWork(tx, request.staffId, back, ignore);

  await tx.shift.update({ where: { id: shift.id }, data: { staffId: request.withStaffId } });
  if (back) await tx.shift.update({ where: { id: back.id }, data: { staffId: request.staffId } });
  await notifyStaff(tx, [request.withStaffId], `You have been given a shift: ${describeShift(shift)}.`);
  if (back) await notifyStaff(tx, [request.withStaffId], `You no longer have this shift: ${describeShift(back)}.`);
}

export async function decideRequest(id, { status, decisionNote }, actorId, prisma) {
  return prisma.$transaction(async (tx) => {
    const request = await tx.rotaRequest.findUnique({ where: { id }, include: REQUEST_INCLUDE });
    if (!request) throw new AppError('Request not found.', 404, 'RECORD_NOT_FOUND');
    await lockStaff(tx, [request.staffId, request.withStaffId]);

    // Only an approved absence can be cancelled by a manager; everything else is decided once.
    const from = status === 'CANCELLED' ? { status: 'APPROVED', type: { in: ABSENCES } } : { status: 'PENDING' };
    const { count } = await tx.rotaRequest.updateMany({
      where: { id, ...from },
      data: { status, decisionNote, decidedById: actorId, decidedAt: new Date() },
    });
    if (count === 0) throw new AppError('This request has already been dealt with.', 409, 'REQUEST_CLOSED');

    let freed = 0;
    if (status === 'APPROVED') {
      if (request.type === 'SWAP') await applySwap(tx, request);
      else freed = await freeShifts(tx, request);
    }

    const what =
      request.type === 'SWAP'
        ? `shift swap for ${describeShift(request.shift)}`
        : `${TYPE_NAMES[request.type]} for ${describeDates(request)}`;
    const note = decisionNote ? ` Note: ${decisionNote}` : '';
    await notifyStaff(tx, [request.staffId], `Your ${what} has been ${status.toLowerCase()}.${note}`);
    if (request.type === 'SWAP' && status === 'DECLINED') {
      await notifyStaff(tx, [request.withStaffId], `The swap with ${fullName(request.staff)} for ${describeShift(request.shift)} was declined.`);
    }
    return { item: await tx.rotaRequest.findUnique({ where: { id }, include: REQUEST_INCLUDE }), freed };
  });
}
