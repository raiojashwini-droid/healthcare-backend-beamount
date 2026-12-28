import { formatDay, formatUkTime } from '../utils/ukTime.js';

export function describeShift(shift) {
  return `${shift.shiftType.name} at ${shift.service.name} on ${formatDay(shift.date)}, ${formatUkTime(shift.startsAt)}–${formatUkTime(shift.endsAt)}`;
}

/** Adds an in-app notification for each staff member who has a login. */
export async function notifyStaff(tx, staffIds, message, link = '/my-rota') {
  const staff = await tx.staffProfile.findMany({
    where: { id: { in: staffIds.filter(Boolean) }, userId: { not: null } },
    select: { userId: true },
  });
  if (staff.length === 0) return;
  await tx.notification.createMany({ data: staff.map(({ userId }) => ({ userId, message, link })) });
}

export async function listNotifications(userId, prisma) {
  const [unread, items] = await Promise.all([
    prisma.notification.count({ where: { userId, readAt: null } }),
    prisma.notification.findMany({
      where: { userId },
      select: { id: true, message: true, link: true, readAt: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      take: 20,
    }),
  ]);
  return { unread, items };
}

/** Marks everything the user has seen, up to the newest one on their screen. */
export async function markNotificationsRead(userId, upTo, prisma) {
  await prisma.notification.updateMany({
    where: { userId, readAt: null, createdAt: { lte: upTo } },
    data: { readAt: new Date() },
  });
  return listNotifications(userId, prisma);
}
