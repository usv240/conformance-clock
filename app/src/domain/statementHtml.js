/*
 * Render a published statement as an accessible HTML page and as Markdown.
 *
 * Structure follows the model accessibility statement in Commission Implementing
 * Decision (EU) 2018/1523: compliance status, non-accessible content, preparation
 * of the statement, feedback and contact, enforcement procedure.
 * The page has no scripts, uses semantic headings and a lang attribute, and is
 * light by default with a dark scheme from prefers-color-scheme.
 */
import { formatDate } from './dates.js';
import { STATUS_LABELS } from './statement.js';
import { WCAG22 } from './wcag.js';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

const STATUS_SENTENCE = {
  fully: 'fully conforms with',
  partially: 'is partially conformant with',
  not: 'is not conformant with',
};

const standardName = (target) => `the Web Content Accessibility Guidelines (WCAG) 2.2, Level ${target}`;

/** Only http(s) links are written into the page. */
const safeUrl = (u) => (/^https?:\/\//i.test(String(u || '')) ? String(u) : '');

/** Add a full stop when free text (such as the method) does not already end a sentence. */
export const endSentence = (s) => {
  const t = String(s ?? '').trim();
  return !t || /[.?!]["')\]]?$/.test(t) ? t : `${t}.`;
};

/**
 * The line under each row. Drafted rows already say "This fails WCAG 1.3.1 Info and
 * Relationships.", so when the row text names its criterion only the level is added;
 * otherwise (a reworded row) the criterion is written out in full.
 *
 * `today` (YYYY-MM-DD) is the day the page is served. A published version is frozen,
 * but its fix-by dates are promises in time: once one has passed, the page says so
 * instead of still reading "We plan to fix this by" a date in the past.
 */
export const rowMeta = (r, today) => {
  const sc = WCAG22[r.criterion];
  const named = String(r.text || '').includes(`WCAG ${r.criterion}`);
  const what = named ? `Level ${r.level}.` : `WCAG ${r.criterion}${sc ? ` ${sc.name}` : ''} (Level ${r.level}).`;
  if (!r.fixBy) return what;
  // "has passed", not "has passed since publishing": a row can already be overdue on the day it is published.
  if (today && r.fixBy < today) return `${what} We planned to fix this by ${formatDate(r.fixBy)}; that date has passed.`;
  return `${what} We plan to fix this by ${formatDate(r.fixBy)}.`;
};

/**
 * The public sign-off sentence. Public outputs never name a person: the statement says that
 * a named team member signed each row, and who it was stays in Jira (the Statement tab and
 * the audit log), where only people with access to the project can see it.
 */
export const SIGN_OFF = 'Each listed issue was reviewed and signed off by a named member of the team; who signed each one is recorded in the team\'s issue tracker.';

/** The statement as a public HTML page. It takes no names: see SIGN_OFF. */
export const renderHtml = (v, _names, { today } = {}) => {
  const h = v.header || {};
  const scopeUrl = safeUrl(h.scopeUrl);
  const rows = v.rows
    .map((r) => `<li><p>${escapeHtml(endSentence(r.text))}</p>\n<p class="meta">${escapeHtml(rowMeta(r, today))}</p></li>`)
    .join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Accessibility statement for ${escapeHtml(h.scope)}</title>
<style>
:root{color-scheme:light dark;--fg:#172b4d;--bg:#ffffff;--muted:#44546f;--line:#dcdfe4;--link:#0c66e4}
@media (prefers-color-scheme:dark){:root{--fg:#dee4ea;--bg:#1d2125;--muted:#b6c2cf;--line:#38414a;--link:#85b8ff}}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:44rem;margin:0 auto;padding:2.5rem 1.25rem 4rem}
h1{font-size:1.75rem;line-height:1.25;margin:0 0 1rem}h2{font-size:1.2rem;margin:2.25rem 0 .5rem}
a{color:var(--link)}.meta{color:var(--muted);font-size:.95rem;margin-top:-.5rem}
ul{padding-left:1.25rem}li{margin:0 0 1rem}footer{border-top:1px solid var(--line);margin-top:3rem;padding-top:1rem;color:var(--muted);font-size:.9rem}
</style>
</head>
<body>
<main>
<h1>Accessibility statement for ${escapeHtml(h.scope)}</h1>
<p>${escapeHtml(h.organisation)} is committed to making ${
    scopeUrl ? `<a href="${escapeHtml(scopeUrl)}">${escapeHtml(h.scope)}</a>` : escapeHtml(h.scope)
  } accessible.</p>
<h2>Compliance status</h2>
<p>This website ${STATUS_SENTENCE[v.status]} ${standardName(v.target)}${
    v.rows.length ? ', due to the non-compliances listed below' : ''
  }.</p>
${v.rows.length ? `<h2>Non-accessible content</h2>\n<ul>\n${rows}\n</ul>` : ''}
<h2>Preparation of this accessibility statement</h2>
<p>This statement was prepared on ${escapeHtml(formatDate(String(v.publishedAt).slice(0, 10)))} (version ${escapeHtml(v.n)}). ${
    h.method ? escapeHtml(endSentence(h.method)) : 'It is based on a self-assessment by the team.'
  }${v.rows.length ? ` ${escapeHtml(SIGN_OFF)}` : ''}</p>
<h2>Feedback and contact information</h2>
<p>If you find a barrier not listed here, tell us: ${escapeHtml(h.contact)}.</p>
${h.enforcement ? `<h2>Enforcement procedure</h2>\n<p>${escapeHtml(h.enforcement)}</p>` : ''}
<footer>Fix-by dates come from the team's published policy. Known issues are kept in line with the team's issue tracker by Conformance Clock.</footer>
</main>
</body>
</html>`;
};

/** The statement as public Markdown. It takes no names: see SIGN_OFF. */
export const renderMarkdown = (v, _names, { today } = {}) => {
  const h = v.header || {};
  const lines = [
    `# Accessibility statement for ${h.scope}`,
    '',
    `${h.organisation} is committed to making ${h.scope}${h.scopeUrl ? ` (${h.scopeUrl})` : ''} accessible.`,
    '',
    '## Compliance status',
    '',
    `This website ${STATUS_SENTENCE[v.status]} ${standardName(v.target)}${v.rows.length ? ', due to the non-compliances listed below' : ''}.`,
  ];
  if (v.rows.length) {
    lines.push('', '## Non-accessible content', '');
    for (const r of v.rows) lines.push(`- ${endSentence(r.text)} ${rowMeta(r, today)}`);
  }
  lines.push(
    '',
    '## Preparation of this accessibility statement',
    '',
    `Prepared on ${formatDate(String(v.publishedAt).slice(0, 10))} (version ${v.n}). ${h.method ? endSentence(h.method) : 'It is based on a self-assessment by the team.'}${v.rows.length ? ` ${SIGN_OFF}` : ''}`,
    '',
    '## Feedback and contact information',
    '',
    `If you find a barrier not listed here, tell us: ${h.contact}.`,
  );
  if (h.enforcement) lines.push('', '## Enforcement procedure', '', h.enforcement);
  return `${lines.join('\n')}\n`;
};

/**
 * A published version for use outside Jira, with no personal data in it: no display names
 * and no account IDs. Each row says it was signed off; who signed stays in Jira.
 * `sha256` is the hash taken at publication over the full record, so it cannot be recomputed
 * from this copy; it identifies the version.
 */
export const publicVersion = (v) => {
  const { publishedBy, rows, ...rest } = v; // eslint-disable-line no-unused-vars
  return {
    ...rest,
    rows: (rows || []).map(({ signedBy, ...row }) => ({ ...row, signedOff: Boolean(signedBy) })),
  };
};

export { STATUS_LABELS };
