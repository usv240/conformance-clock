/*
 * Date helpers for calendar dates written as 'YYYY-MM-DD'.
 *
 * Fix-by dates are calendar dates, not instants, so all arithmetic here works on
 * UTC midnight of the given date. That avoids daylight-saving surprises: adding
 * 14 days to 2026-03-20 is always 2026-04-03 wherever the server runs.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** True for a real calendar date string such as '2026-02-28' (rejects '2026-02-30'). */
export const isDate = (s) => {
  if (typeof s !== 'string' || !DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

/** Add `n` whole days to a 'YYYY-MM-DD' date. */
export const addDays = (date, n) => {
  if (!isDate(date)) throw new Error(`Not a date: ${date}`);
  const d = new Date(`${date}T00:00:00Z`);
  return new Date(d.getTime() + n * DAY_MS).toISOString().slice(0, 10);
};

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export const daysBetween = (from, to) => {
  if (!isDate(from) || !isDate(to)) throw new Error(`Not a date: ${from} or ${to}`);
  return Math.round((new Date(`${to}T00:00:00Z`) - new Date(`${from}T00:00:00Z`)) / DAY_MS);
};

/**
 * The calendar date of an instant in a given IANA time zone.
 * Jira returns created times such as '2026-12-08T09:56:12.345+0000'; the clock starts
 * on the date the team saw, in the site's time zone.
 */
export const dateInZone = (instant, timeZone = 'UTC') => {
  // Jira writes offsets as +0000; Date wants +00:00.
  const iso = String(instant).replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) throw new Error(`Not an instant: ${instant}`);
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(d)
    .reduce((acc, p) => ({ ...acc, [p.type]: p.value }), {});
  return `${parts.year}-${parts.month}-${parts.day}`;
};

/** '2026-12-22' -> '22 Dec 2026' (unambiguous for readers in every country). */
export const formatDate = (date) => {
  if (!isDate(date)) return '';
  const d = new Date(`${date}T00:00:00Z`);
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(d);
};
