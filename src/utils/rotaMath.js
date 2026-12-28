const DAY_MS = 86400000;
const dayKey = (date) => date.toISOString().slice(0, 10);
const round = (n) => Math.round(n * 100) / 100;

export const addDays = (date, n) => new Date(date.getTime() + n * DAY_MS);

/** 1 for Monday to 7 for Sunday. */
export const weekday = (date) => date.getUTCDay() || 7;

export function weekOf(date) {
  const from = addDays(date, 1 - weekday(date));
  return { from, to: addDays(from, 6) };
}

export function shiftHours({ startsAt, endsAt, shiftType }) {
  return Math.max(0, (endsAt - startsAt) / 3600000 - shiftType.breakMinutes / 60);
}

/**
 * Hours for one person in one Monday to Sunday week. Shift types that do not count toward
 * hours (sleep-in) are kept separate and never make overtime.
 */
export function sumWeek(shifts, contractedHours) {
  let counted = 0;
  let sleepIn = 0;
  for (const shift of shifts) {
    if (shift.shiftType.countsTowardHours) counted += shiftHours(shift);
    else sleepIn += shiftHours(shift);
  }
  const overtime = contractedHours == null ? 0 : Math.max(0, counted - contractedHours);
  return { counted: round(counted), sleepIn: round(sleepIn), total: round(counted + sleepIn), overtime: round(overtime) };
}

/** Days on which a service has fewer staff on a shift than it needs. */
export function findShortages({ from, to, requirements, shifts }) {
  const filled = new Map();
  for (const s of shifts) {
    if (!s.staffId) continue;
    const key = `${dayKey(s.date)}|${s.serviceId}|${s.shiftTypeId}`;
    filled.set(key, (filled.get(key) || 0) + 1);
  }
  const shortages = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    for (const r of requirements) {
      const count = filled.get(`${dayKey(date)}|${r.serviceId}|${r.shiftTypeId}`) || 0;
      if (count < r.minStaff) {
        shortages.push({
          date: dayKey(date),
          serviceId: r.serviceId,
          service: r.service.name,
          shiftTypeId: r.shiftTypeId,
          shiftType: r.shiftType.name,
          filled: count,
          needed: r.minStaff,
        });
      }
    }
  }
  return shortages;
}

/** Titles of the mandatory courses this person has no valid training for on `date`. */
export function findTrainingGaps(courses, records, date) {
  return courses
    .filter(
      (course) =>
        !records.some((r) => {
          if (r.courseId !== course.id || r.status !== 'COMPLETED' || !r.completedDate) return false;
          let expiry = r.expiryDate;
          if (!expiry && course.validityMonths) {
            expiry = new Date(r.completedDate);
            expiry.setUTCMonth(expiry.getUTCMonth() + course.validityMonths);
          }
          return !expiry || expiry >= date;
        })
    )
    .map((course) => course.title);
}
