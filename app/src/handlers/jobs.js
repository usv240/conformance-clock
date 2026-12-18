/*
 * Scheduled and event triggers.
 *   dailySweep:     once a day, every project with a saved policy.
 *   onIssueCreated: if a project turned on "suggest on create" and AI is on, suggest criteria
 *                   for a new in-scope issue. Suggestions only; nothing is confirmed.
 *   personalDataReport: once a week, report the account IDs the app keeps to Atlassian and
 *                   remove the IDs of closed accounts.
 */
import { sweepProject, suggest, inScope, applyRecompute, refreshStatementCheck } from '../services/clock.js';
import { accuracyStep } from '../services/accuracy.js';
import { runPersonalDataReport } from '../services/privacy.js';
import { getProjects, getPolicy, getBudget } from '../platform/store.js';
import { log, logError } from '../platform/log.js';

export const dailySweep = async () => {
  const projects = await getProjects();
  for (const p of projects) {
    try {
      await sweepProject(p);
    } catch (err) {
      logError('sweep.failed', err, { project: p });
    }
  }
  log('sweep.done', { projects: projects.length });
};

export const personalDataReport = async () => {
  try {
    await runPersonalDataReport('schedule');
  } catch (err) {
    logError('privacy.failed', err);
  }
};

export const onIssueCreated = async (event) => {
  try {
    if (event?.atlassianId && event.selfGenerated) return; // the app's own imports
    const key = event?.issue?.key;
    const projectKey = event?.issue?.fields?.project?.key;
    if (!key || !projectKey) return;
    const [policy, budget, projects] = await Promise.all([getPolicy(projectKey), getBudget(), getProjects()]);
    if (!projects.includes(projectKey) || !policy.suggestOnCreate || !budget.enabled) return;
    if (!(await inScope(key, policy))) return;
    await suggest(key, 'app:on-create');
    log('event.suggested', { key });
  } catch (err) {
    logError('event.created', err);
  }
};

/*
 * onIssueUpdated: when a tracked bug's resolution or labels change, re-check the published
 * statement at once, so "needs review" does not wait for the daily sweep. Reads only, plus
 * the app's own storage.
 */
const WATCHED = new Set(['resolution', 'labels', 'status']);
export const onIssueUpdated = async (event) => {
  try {
    const projectKey = event?.issue?.fields?.project?.key;
    const changed = (event?.changelog?.items || []).some((i) => WATCHED.has(String(i.field || '').toLowerCase()));
    if (!projectKey || !changed) return;
    if (!(await getProjects()).includes(projectKey)) return;
    const reasons = await refreshStatementCheck(projectKey);
    log('event.updated', { key: event.issue.key, reasons });
  } catch (err) {
    logError('event.updated', err);
  }
};

/* clock-jobs queue: policy recompute for large backlogs, the measured suggestion run, and a personal data report started by hand. */
export const jobConsumer = async (event) => {
  const body = event?.body || {};
  try {
    if (body.job === 'recompute') await applyRecompute(body.projectKey, body.version);
    else if (body.job === 'accuracy') await accuracyStep(body.id);
    else if (body.job === 'privacy') await runPersonalDataReport('person');
    else log('job.unknown', { job: body.job });
  } catch (err) {
    logError(`job.${body.job}`, err);
    throw err; // let the queue retry
  }
};
