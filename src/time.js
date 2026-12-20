// -----------------------------------------------------------------------------
// Norwegian time. NVE writes the validity of its warnings in the local time
// of Norway WITHOUT an offset ("2026-12-20T07:00:00", "…T06:59:59"): read
// here in the Europe/Oslo zone (CET/CEST, with its changes of time), never in
// the zone of the Gladys machine. Times with an offset are read as written.
// Pure.
// -----------------------------------------------------------------------------

const ZONE = 'Europe/Oslo';

const FORMAT = new Intl.DateTimeFormat('en-GB', {
  timeZone: ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

/** The wall clock of Oslo at `ms`: { year, month, day, hour, minute, second }. */
export function osloParts(ms) {
  const parts = {};
  for (const { type, value } of FORMAT.formatToParts(new Date(ms))) {
    if (type !== 'literal') parts[type] = Number(value);
  }
  return parts;
}

/** The offset of Oslo from UTC at `ms`, in ms (3_600_000 in winter, 7_200_000 in summer). */
export function osloOffset(ms) {
  const p = osloParts(ms);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(ms / 1000) * 1000;
}

const pad = (n, size = 2) => String(n).padStart(size, '0');

/** The date in Oslo at `ms`, "YYYY-MM-DD". */
export function osloDate(ms) {
  const p = osloParts(ms);
  return `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}`;
}

/** "YYYY-MM-DD" + n days (calendar days). */
export function addDays(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?$/;
const WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/;

/**
 * An NVE time -> ms since the epoch; null when absent or unreadable (never
 * "now", never 0). Without an offset, it is the wall clock of Oslo.
 */
export function parseNveTime(value) {
  if (typeof value !== 'string' || value.length > 40) return null;
  if (WITH_OFFSET.test(value)) {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : null;
  }
  const m = LOCAL.exec(value);
  if (!m) return null;
  const [year, month, day, hour, minute, second = 0] = m.slice(1).map((v) => Number(v ?? 0));
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return null;
  }
  const asUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  if (new Date(asUtc).getUTCDate() !== day) return null; // 31 April and the like
  // The offset at the guess, then at the result (the two differ only around
  // a change of time: 01:30 on the last Sunday of March is still winter time).
  return asUtc - osloOffset(asUtc - osloOffset(asUtc));
}

/** "2026-12-20 07:00" in Oslo time, for the texts. */
export function formatOslo(ms) {
  if (!Number.isFinite(ms)) return '?';
  const p = osloParts(ms);
  return `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)} ${pad(p.hour)}:${pad(p.minute)}`;
}
