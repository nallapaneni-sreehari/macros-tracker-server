/**
 * Time helpers for notifications: every decision ("is it past breakfast?",
 * "is it daytime?") is made in the user's own time zone, which the phone
 * sends when it registers for push.
 */

const DEFAULT_TIME_ZONE = process.env.DEFAULT_TIME_ZONE || 'Asia/Kolkata';

/** A valid IANA zone name, else the default. */
function safeTimeZone(timeZone) {
  if (!timeZone || typeof timeZone !== 'string') return DEFAULT_TIME_ZONE;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return timeZone;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

/**
 * The local calendar day and time in a zone.
 * → { date: 'YYYY-MM-DD', minutes: minutes since local midnight, weekday: 'Mon', timeZone }
 */
function localNow(timeZone, now = new Date()) {
  const tz = safeTimeZone(timeZone);
  const parts = {};
  new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  })
    .formatToParts(now)
    .forEach((p) => { parts[p.type] = p.value; });
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
    weekday: parts.weekday,
    timeZone: tz,
  };
}

/** 'HH:MM' → minutes since midnight; null for anything else. */
function toMinutes(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/** 'YYYY-MM-DD' moved by n days (calendar arithmetic, no time zone involved). */
function addDays(dateKey, n) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

module.exports = { DEFAULT_TIME_ZONE, safeTimeZone, localNow, toMinutes, addDays };
