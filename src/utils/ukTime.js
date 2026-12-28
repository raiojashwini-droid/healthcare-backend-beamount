const UK_PARTS = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function ukOffsetMs(instant) {
  const p = Object.fromEntries(UK_PARTS.formatToParts(instant).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - instant.getTime();
}

/** The moment a UK clock shows `time` (HH:MM) on `date` (a UTC-midnight Date), plus optional days. */
export function ukDateTime(date, time, addDays = 0) {
  const [h, m] = time.split(':').map(Number);
  const wall = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + addDays, h, m);
  const guess = wall - ukOffsetMs(new Date(wall));
  return new Date(wall - ukOffsetMs(new Date(guess)));
}

const UK_TIME = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' });
const DAY = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });

export const formatUkTime = (instant) => UK_TIME.format(instant);
/** For date-only values, which are stored as UTC midnight. */
export const formatDay = (date) => DAY.format(date);
