const pad = (n: number) => String(n).padStart(2, '0');
const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Local calendar day key, YYYY-MM-DD. */
export function dayKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayKey(now: number): string {
  return dayKey(now);
}

/** Parses a local day key into a Date at local noon (avoids DST midnight edge cases). */
export function parseDayKey(key: string): Date | null {
  if (!DAY_KEY_RE.test(key)) return null;
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(y, m - 1, d, 12, 0, 0, 0);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return date;
}

export function isValidDayKey(key: string): boolean {
  return parseDayKey(key) !== null;
}

/** [startMs, endMs) of a local calendar day. */
export function dayBounds(key: string): [number, number] {
  const [y, m, d] = key.split('-').map(Number);
  const start = new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
  const end = new Date(y, m - 1, d + 1, 0, 0, 0, 0).getTime();
  return [start, end];
}

export function addDaysKey(key: string, delta: number): string {
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(y, m - 1, d + delta, 12, 0, 0, 0);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const fmtShort = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const fmtMedium = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const fmtDateTime = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});
const fmtMonthShort = new Intl.DateTimeFormat(undefined, { month: 'short' });

export function formatMonthDay(ts: number): string {
  return fmtShort.format(ts);
}

export function formatFullDate(ts: number): string {
  return fmtMedium.format(ts);
}

export function formatDateTime(ts: number): string {
  return fmtDateTime.format(ts);
}

export function formatDayKey(key: string): string {
  const d = parseDayKey(key);
  return d ? fmtMedium.format(d.getTime()) : key;
}

export function formatDayKeyShort(key: string): string {
  const d = parseDayKey(key);
  return d ? fmtShort.format(d.getTime()) : key;
}

export function monthShort(ts: number): string {
  return fmtMonthShort.format(ts);
}

/** Formats epoch ms for <input type="datetime-local"> in local time. */
export function toDateTimeLocal(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromDateTimeLocal(value: string): number | null {
  if (!value) return null;
  const t = new Date(value).getTime();
  return Number.isFinite(t) ? t : null;
}

export function relativeDayLabel(key: string, today: string): string {
  if (key === today) return 'Today';
  if (key === addDaysKey(today, -1)) return 'Yesterday';
  return formatDayKey(key);
}

/** Relative time like "5 min ago" for small meta labels. */
export function timeAgo(ts: number, now: number): string {
  const diff = Math.max(0, now - ts);
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}
