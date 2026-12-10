// Weekly-on-a-weekday / monthly-on-a-date schedules are saved as UTC cron
// lines: the backend runs cron exactly (croniter), while its simple
// weekly/monthly only add 7/30 days to the last run and drift off the day.
// The picker is in local time, so converting can move the day by one
// (e.g. Monday 02:00 IST is Sunday 20:30 UTC). Today's date is the reference,
// like localTimeToUtc in CrawlSchedulesPage, so the current DST offset is used.

const dayIndex = (y, m, d) => Date.UTC(y, m, d) / 864e5;

// Days the UTC date is ahead of (+1) or behind (-1) the local date at that time.
function utcShift(d) {
  return dayIndex(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - dayIndex(d.getFullYear(), d.getMonth(), d.getDate());
}

// freq 'weekly' (day 0-6, Sunday = 0) or 'monthly' (day 1-28), hhmm local.
export function dayScheduleToCron(freq, day, hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  const shift = utcShift(d);
  const time = `${d.getUTCMinutes()} ${d.getUTCHours()}`;
  if (freq === 'weekly') return `${time} * * ${(day + shift + 7) % 7}`;
  // ponytail: day 28 + 1 gives 29, which skips non-leap Februaries; only hits
  // zones behind UTC at late-evening times.
  const dom = day + shift;
  return `${time} ${dom === 0 ? 'L' : dom} * *`;
}

// The reverse, for cron lines this page wrote; null for any other cron.
export function cronToDaySchedule(expr) {
  const m = (expr || '').trim().match(/^(\d+) (\d+) (\*|L|\d+) \* (\*|\d)$/);
  if (!m) return null;
  const [, min, hour, dom, dow] = m;
  if ((dom === '*') === (dow === '*')) return null;
  const d = new Date();
  d.setUTCHours(Number(hour), Number(min), 0, 0);
  const shift = -utcShift(d);
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (dow !== '*') return { freq: 'weekly', day: (Number(dow) + shift + 7) % 7, time };
  const day = dom === 'L' ? 1 : Number(dom) + shift;
  if (day < 1 || day > 28 || (dom === 'L' && shift !== 1)) return null;
  return { freq: 'monthly', day, time };
}
