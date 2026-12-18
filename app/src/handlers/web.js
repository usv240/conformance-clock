/*
 * Web triggers.
 *
 * clock-public: GET ?p=CLOCK          -> the latest PUBLISHED statement as HTML (never a draft)
 *               GET ?p=CLOCK&format=md -> the same as Markdown
 *               GET ?preset=larkspur   -> the sample audit CSV (a demo preset to download)
 * clock-api:    GET ?path=status&journey=checkout   with header x-clock-key
 *               GET ?path=statement                  with header x-clock-key
 *
 * Both are public URLs; the API checks a hashed key and a rate limit.
 */
import { renderPublished, status } from '../services/clock.js';
import { verifyKey } from '../services/apikeys.js';
import { sampleCsv } from '../seed/presets.js';
import { log, logError } from '../platform/log.js';

const PROJECT_RE = /^[A-Z][A-Z0-9_]{1,9}$/;
const q = (req, name) => (req.queryParameters?.[name] || [])[0] || '';
const respond = (statusCode, body, type = 'application/json; charset=utf-8', extra = {}) => ({
  statusCode,
  headers: { 'Content-Type': [type], 'Cache-Control': ['no-store'], ...extra },
  body: typeof body === 'string' ? body : JSON.stringify(body, null, 2),
});

const notFound = (msg) =>
  respond(404, `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Not found</title></head><body><main><h1>Not found</h1><p>${msg}</p></main></body></html>`, 'text/html; charset=utf-8');

export const publicStatement = async (req) => {
  try {
    if (q(req, 'preset') === 'larkspur') {
      return respond(200, sampleCsv(), 'text/csv; charset=utf-8', { 'Content-Disposition': ['attachment; filename="larkspur-sample-audit.csv"'] });
    }
    const p = q(req, 'p').toUpperCase();
    if (!PROJECT_RE.test(p)) return notFound('Add ?p= and a project key, for example ?p=CLOCK.');
    const format = q(req, 'format') === 'md' ? 'md' : 'html';
    const body = await renderPublished(p, format);
    if (!body) return notFound('No accessibility statement has been published for this project yet.');
    log('web.statement', { project: p, format });
    return respond(200, body, format === 'md' ? 'text/markdown; charset=utf-8' : 'text/html; charset=utf-8');
  } catch (err) {
    logError('web.statement', err);
    return respond(503, `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Statement not available</title></head><body><main><h1>Statement not available right now</h1><p>Please try again in a few minutes.</p></main></body></html>`, 'text/html; charset=utf-8');
  }
};

export const developerApi = async (req) => {
  try {
    const auth = await verifyKey((req.headers?.['x-clock-key'] || [])[0]);
    if (!auth.ok) return respond(auth.status, { error: auth.error });
    const path = q(req, 'path') || 'status';
    log('web.api', { project: auth.project, path });
    if (path === 'status') return respond(200, await status(auth.project, q(req, 'journey')));
    if (path === 'statement') {
      const v = await renderPublished(auth.project, 'json');
      return v ? respond(200, v) : respond(404, { error: 'No published statement yet.' });
    }
    return respond(404, { error: 'Unknown path. Use path=status or path=statement.' });
  } catch (err) {
    logError('web.api', err);
    return respond(500, { error: 'The request could not be completed. Try again in a minute.' });
  }
};
