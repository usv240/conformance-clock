/*
 * Bring your own data: import an existing accessibility audit as CSV.
 * Columns (header row required, case-insensitive, any order):
 *   summary (required), description, criterion, page_or_component, journey, found_on
 * found_on is the day the audit found the problem (YYYY-MM-DD). The fix-by clock starts
 * there, because that is when the team first knew, not on the day the file was imported.
 */
import { WCAG22 } from './wcag.js';
import { isDate } from './dates.js';

/** RFC 4180 CSV parser: quoted fields, doubled quotes, commas and newlines in quotes. */
export const parseCsv = (text) => {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const s = String(text || '').replace(/^﻿/, '');
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') { field += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i += 1;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
};

export const MAX_ROWS = 100; // one import creates at most this many issues (services/clock.js applyImport)
const COLUMNS = ['summary', 'description', 'criterion', 'page_or_component', 'journey', 'found_on'];

/**
 * Turn CSV text into import rows with per-row problems.
 * `today` ('YYYY-MM-DD') is used to refuse a found_on date in the future.
 * Returns { rows: [{ line, summary, description, criterion, page, journey, foundOn, problems }], errors }.
 */
export const readAudit = (text, journeyKeys = [], today = new Date().toISOString().slice(0, 10)) => {
  const table = parseCsv(text);
  if (table.length === 0) return { rows: [], errors: ['The file is empty.'] };
  const header = table[0].map((h) => h.trim().toLowerCase());
  if (!header.includes('summary')) return { rows: [], errors: ['The first row must be a header with a "summary" column.'] };
  const unknown = header.filter((h) => h && !COLUMNS.includes(h));
  const errors = unknown.length ? [`Ignored columns: ${unknown.join(', ')}.`] : [];
  const body = table.slice(1);
  if (body.length > MAX_ROWS) errors.push(`Only the first ${MAX_ROWS} rows are imported.`);
  const col = (r, name) => String(r[header.indexOf(name)] ?? '').trim();
  const rows = body.slice(0, MAX_ROWS).map((r, idx) => {
    const problems = [];
    const summary = col(r, 'summary');
    const criterion = col(r, 'criterion').replace(/^(sc|wcag)\s*/i, '');
    const journey = col(r, 'journey').toLowerCase();
    if (!summary) problems.push('Summary is empty.');
    if (summary.length > 250) problems.push('Summary is longer than 250 characters.');
    if (criterion && !WCAG22[criterion]) problems.push(`"${criterion}" is not a WCAG 2.2 criterion number.`);
    if (journey && !journeyKeys.includes(journey)) problems.push(`Journey "${journey}" is not in the policy; it will be "other".`);
    const found = header.includes('found_on') ? col(r, 'found_on') : '';
    const foundOk = isDate(found) && found <= today;
    if (found && !isDate(found)) problems.push(`"${found}" is not a date like 2026-11-28; the clock will start on the day of import.`);
    else if (found && !foundOk) problems.push(`Found-on date ${found} is in the future; the clock will start on the day of import.`);
    return {
      foundOn: foundOk ? found : '',
      line: idx + 2,
      summary,
      description: col(r, 'description'),
      criterion: WCAG22[criterion] ? criterion : '',
      page: col(r, 'page_or_component'),
      journey: journeyKeys.includes(journey) ? journey : '',
      problems,
    };
  });
  return { rows, errors };
};
