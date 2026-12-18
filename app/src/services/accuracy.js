/*
 * The accuracy re-run: the shipped suggestion prompt, on the 83 public bug reports measured
 * on day 1, scored against the frozen ground truth (src/seed/accuracySet.js).
 *
 * Every call is billed through Forge LLM, so:
 *   - only a project admin can start it, from one button on the Health tab;
 *   - AI must be on, and every call goes through budgetedChat, so the $1.00 daily cap holds;
 *   - if the cap is reached part way, the run stops and is scored as "stopped", never padded.
 * It runs on the clock-jobs queue in batches, so it is not bound by the resolver time limit.
 */
import { Queue } from '@forge/events';
import { get, set, audit, getBudget } from '../platform/store.js';
import { budgetedChat, BudgetError, creditsFor } from '../platform/llm.js';
import { canAdministerProject } from '../platform/jira.js';
import { log } from '../platform/log.js';
import { buildMessages, parseSuggestions } from '../domain/suggest.js';
import { scoreRun, estimateRunUsd } from '../domain/accuracy.js';
import { REPORTS, TRUTH, GROUND_TRUTH_SHA256 } from '../seed/accuracySet.js';

export const JOBS_QUEUE = 'clock-jobs';
const RUN_KEY = 'accuracy:run';
const BATCH = 12;
const PARALLEL = 4;
const MODEL = 'claude-haiku-5-5';

const newId = () => `acc-${Date.now().toString(36)}`;

/** What the Health and Overview tabs show: the estimate, and the last run if any. */
export const accuracyView = async () => {
  const run = await get(RUN_KEY);
  const budget = await getBudget();
  return {
    model: MODEL,
    reports: REPORTS.length,
    estimateUsd: estimateRunUsd(await creditsFor(MODEL)),
    aiEnabled: budget.enabled,
    capUsd: budget.dailyCapUsd,
    run: run ? { ...run, outputs: undefined } : null,
  };
};

export const startAccuracyRun = async (projectKey, accountId) => {
  if (!(await canAdministerProject(projectKey))) throw new Error('Only a project admin can start a measured run.');
  const budget = await getBudget();
  if (!budget.enabled) throw new Error('Turn AI suggestions on first. The run uses the same daily limit.');
  const current = await get(RUN_KEY);
  const fresh = current?.state === 'running' && Date.now() - Date.parse(current.updatedAt) < 20 * 60 * 1000;
  if (fresh) throw new Error('A measured run is already going. Its result appears here when it finishes.');
  const run = {
    id: newId(), state: 'running', model: MODEL, startedBy: accountId, startedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(), done: 0, total: REPORTS.length, costUsd: 0, outputs: [],
    groundTruthSha256: GROUND_TRUTH_SHA256,
  };
  await set(RUN_KEY, run);
  await new Queue({ key: JOBS_QUEUE }).push({ body: { job: 'accuracy', id: run.id } });
  await audit(projectKey, { who: accountId, what: 'start measured suggestion run' });
  return { id: run.id };
};

/** One suggestion for one report. Returns { id, s: [criteria], costUsd } or { id, error }. */
const suggestOne = async (r) => {
  const res = await budgetedChat({ purpose: 'accuracy', model: MODEL, messages: buildMessages(r.title, r.body) });
  return { id: r.id, s: parseSuggestions(res.text).map((x) => x.sc), costUsd: res.costUsd };
};

/** Queue step: the next batch of reports, then push the rest or score the run. */
export const accuracyStep = async (id) => {
  const run = await get(RUN_KEY);
  if (!run || run.id !== id || run.state !== 'running') return;
  const todo = REPORTS.slice(run.done, run.done + BATCH);
  const out = [];
  let stopped = null;
  for (let i = 0; i < todo.length && !stopped; i += PARALLEL) {
    const results = await Promise.allSettled(todo.slice(i, i + PARALLEL).map(suggestOne));
    results.forEach((r, j) => {
      if (r.status === 'fulfilled') out.push(r.value);
      else if (r.reason instanceof BudgetError) stopped = r.reason.message;
      else out.push({ id: todo[i + j].id, error: String(r.reason?.message || r.reason).slice(0, 160) });
    });
  }
  const outputs = [...run.outputs, ...out];
  const next = {
    ...run,
    outputs,
    done: run.done + out.length,
    costUsd: run.costUsd + out.reduce((n, o) => n + (o.costUsd || 0), 0),
    updatedAt: new Date().toISOString(),
  };
  if (stopped || next.done >= REPORTS.length) {
    const answered = new Set(outputs.map((o) => o.id));
    const score = scoreRun(
      outputs.map((o) => ({ id: o.id, error: o.error, suggestions: (o.s || []).map((sc) => ({ sc })) })),
      TRUTH.filter((t) => answered.has(t.id))
    );
    Object.assign(next, { state: stopped ? 'stopped' : 'done', stoppedReason: stopped, finishedAt: new Date().toISOString(), score });
    log('accuracy.done', { id, state: next.state, top1: score.top1Pct, top3: score.top3Pct, usd: Number(next.costUsd.toFixed(4)) });
  }
  await set(RUN_KEY, next);
  if (next.state === 'running') await new Queue({ key: JOBS_QUEUE }).push({ body: { job: 'accuracy', id } });
};
