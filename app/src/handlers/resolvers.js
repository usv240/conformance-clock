/*
 * UI resolvers for the issue panel and the project page.
 * Each resolver returns { ok: true, data } or { ok: false, error } so the UI can show
 * a plain message instead of a stack trace.
 */
import Resolver from '@forge/resolver';
import { webTrigger } from '@forge/api';
import { getPolicy } from '../platform/store.js';
import { readAsUser } from '../platform/jira.js';
import * as svc from '../services/clock.js';
import * as apikeys from '../services/apikeys.js';
import * as seed from '../services/seed.js';
import * as accuracy from '../services/accuracy.js';
import { BudgetError } from '../platform/llm.js';
import { logError } from '../platform/log.js';
import { WCAG22 } from '../domain/wcag.js';
import { DEFAULT_POLICY } from '../domain/policy.js';
import { sampleCsv } from '../seed/presets.js';

const resolver = new Resolver();

const wrap = (name, fn) =>
  resolver.define(name, async (req) => {
    try {
      // Every Jira read in a resolver runs as the signed-in user, so Jira's permissions apply.
      return { ok: true, data: await readAsUser(() => fn(req.payload || {}, req.context)) };
    } catch (err) {
      if (!(err instanceof BudgetError)) logError(`resolver.${name}`, err);
      return { ok: false, error: String(err.message || err), code: err.code || null };
    }
  });

const issueKeyOf = (ctx) => ctx.extension?.issue?.key;
// The project comes from the Forge context only (the page the person has open), never from the payload.
const projectKeyOf = (ctx) => {
  const key = ctx.extension?.project?.key;
  if (!key) throw new Error('Open this from a Jira project to use it.');
  return key;
};
const me = (ctx) => ctx.accountId;

// The WCAG table for the picker: only what the UI shows.
const CRITERIA = Object.entries(WCAG22).map(([sc, c]) => ({ sc, level: c.level, name: c.name, text: c.text, url: c.url, obsolete: Boolean(c.obsolete) }));
wrap('criteria', () => CRITERIA);

// Issue panel
wrap('panel', (p, ctx) => svc.panelState(issueKeyOf(ctx)));
wrap('suggest', (p, ctx) => svc.suggest(issueKeyOf(ctx), me(ctx)));
wrap('confirm', (p, ctx) => svc.confirm(issueKeyOf(ctx), { criterion: p.criterion, journeyKey: p.journey }, me(ctx)));
wrap('notFailure', (p, ctx) => svc.markNotFailure(issueKeyOf(ctx), p.reason, me(ctx)));
wrap('reopen', (p, ctx) => svc.reopenAssessment(issueKeyOf(ctx), me(ctx)));
wrap('extend', (p, ctx) => svc.extend(issueKeyOf(ctx), { days: p.days, reason: p.reason }, me(ctx)));
wrap('secondOpinion', (p, ctx) => svc.secondOpinion(issueKeyOf(ctx), me(ctx)));

// Project page
wrap('clock', (p, ctx) => svc.clockView(projectKeyOf(ctx)));
wrap('statement', (p, ctx) => svc.statementView(projectKeyOf(ctx)));
wrap('saveHeader', (p, ctx) => svc.saveHeader(projectKeyOf(ctx), p.header, p.status, me(ctx)));
wrap('editRow', (p, ctx) => svc.editRow(projectKeyOf(ctx), p.issueKey, p.text, me(ctx)));
wrap('signRow', (p, ctx) => svc.signStatementRow(projectKeyOf(ctx), p.issueKey, me(ctx)));
wrap('publish', (p, ctx) => svc.publishStatement(projectKeyOf(ctx), me(ctx)));
wrap('export', (p, ctx) => svc.renderPublished(projectKeyOf(ctx), p.format, p.n));
wrap('diff', (p, ctx) => svc.versionDiff(projectKeyOf(ctx), p.n));
wrap('policy', async (p, ctx) => ({ policy: await getPolicy(projectKeyOf(ctx)), defaults: DEFAULT_POLICY }));
wrap('previewPolicy', (p, ctx) => svc.previewPolicy(projectKeyOf(ctx), p.policy));
wrap('savePolicy', (p, ctx) => svc.savePolicy(projectKeyOf(ctx), p.policy, me(ctx)));
wrap('previewImport', (p, ctx) => svc.previewImport(projectKeyOf(ctx), p.csv));
wrap('applyImport', (p, ctx) => svc.applyImport(projectKeyOf(ctx), p.csv, me(ctx)));
wrap('presetCsv', () => sampleCsv());
wrap('health', (p, ctx) => svc.healthView(projectKeyOf(ctx)));
wrap('setAi', (p, ctx) => svc.setAiEnabled(projectKeyOf(ctx), p.enabled, me(ctx)));
wrap('sweepNow', (p, ctx) => svc.sweepNow(projectKeyOf(ctx), me(ctx)));
wrap('privacyNow', (p, ctx) => svc.privacyReportNow(projectKeyOf(ctx), me(ctx)));
wrap('status', (p, ctx) => svc.status(projectKeyOf(ctx), p.journey));
wrap('listKeys', (p, ctx) => apikeys.listKeys(projectKeyOf(ctx)));
wrap('createKey', (p, ctx) => apikeys.createKey(projectKeyOf(ctx), p.label, me(ctx)));
wrap('revokeKey', (p, ctx) => apikeys.revokeKey(projectKeyOf(ctx), p.id, me(ctx)));
wrap('accuracy', () => accuracy.accuracyView());
wrap('startAccuracy', (p, ctx) => accuracy.startAccuracyRun(projectKeyOf(ctx), me(ctx)));
wrap('seedSample', (p, ctx) => seed.seedSample(projectKeyOf(ctx), me(ctx)));
wrap('urls', async () => ({
  statement: await webTrigger.getUrl('clock-public'),
  api: await webTrigger.getUrl('clock-api'),
}));

export const handler = resolver.getDefinitions();
