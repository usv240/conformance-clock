/*
 * Forge Key-Value Storage for Conformance Clock. Every key the app uses is built here,
 * so the whole data model has one home in code: read the `keys` object below to see it.
 */
import { kvs, WhereConditions } from '@forge/kvs';
import { DEFAULT_POLICY } from '../domain/policy.js';
import { DEFAULT_BUDGET } from '../domain/budget.js';

export const keys = {
  policy: (p) => `policy:${p}`,
  draft: (p) => `statement:${p}:draft`,
  version: (p, n) => `statement:${p}:v${String(n).padStart(4, '0')}`,
  latest: (p) => `statement:${p}:latest`,
  audit: (p, iso) => `audit:${p}:${iso}:${Math.random().toString(36).slice(2, 8)}`,
  apiKey: (hash) => `apikey:${hash}`,
  apiKeyIndex: (p) => `apikeys:${p}`,
  rate: (hash, minute) => `rate:${hash}:${minute}`,
  health: (p) => `health:${p}`,
  projects: () => 'projects',
  budget: () => 'budget',
  llmUsage: (day) => `llm-usage:${day}`, // prefix of one day's call records
  llmCall: (day) => `llm-usage:${day}:${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
  debate: (issueKey, day) => `debate:${issueKey}:${day}`,
  privacySeen: () => 'privacy:seen', // { accountId: when it was first stored or last changed }
  privacyLast: () => 'privacy:last', // the last personal data report: counts only, no IDs
};

export const get = (key) => kvs.get(key);
export const set = (key, value, ttlSeconds) =>
  ttlSeconds ? kvs.set(key, value, { ttl: { value: ttlSeconds, unit: 'SECONDS' } }) : kvs.set(key, value);
export const del = (key) => kvs.delete(key);

/** All values whose key starts with `prefix`, newest key last, up to `max`. */
export const list = async (prefix, max = 500) => {
  const out = [];
  let cursor;
  do {
    let q = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(100);
    if (cursor) q = q.cursor(cursor);
    const page = await q.getMany();
    out.push(...page.results);
    cursor = page.nextCursor;
  } while (cursor && out.length < max);
  return out.slice(0, max);
};

/**
 * Every record the app keeps, as { records: [{ key, value }], truncated }.
 * `skip` is a list of key prefixes to leave out; they do not count toward `max`.
 * `truncated` is true when there were more than `max` records, so the caller can say so.
 * Used by the personal data report.
 */
export const listAll = async ({ skip = [], max = 20000 } = {}) => {
  const records = [];
  let cursor;
  do {
    let q = kvs.query().limit(100);
    if (cursor) q = q.cursor(cursor);
    const page = await q.getMany();
    records.push(...page.results.filter((r) => !skip.some((p) => r.key.startsWith(p))));
    cursor = page.nextCursor;
  } while (cursor && records.length < max);
  return { records: records.slice(0, max), truncated: Boolean(cursor) || records.length > max };
};

/** The project's policy, with defaults filled in for anything missing. */
export const getPolicy = async (projectKey) => {
  const saved = await get(keys.policy(projectKey));
  return saved ? { ...structuredClone(DEFAULT_POLICY), ...saved } : { ...structuredClone(DEFAULT_POLICY), version: 0 };
};

/** Projects that have saved a policy (the daily sweep visits these). */
export const getProjects = async () => (await get(keys.projects())) || [];
export const rememberProject = async (projectKey) => {
  const all = await getProjects();
  if (!all.includes(projectKey)) await set(keys.projects(), [...all, projectKey]);
};

/**
 * Whether this install of the app may use AI at all. The Marketplace copy is deployed with
 * the environment variable CLOCK_AI_AVAILABLE=false and without the llm module, so it can
 * never spend on Forge LLM; the judges' copy leaves the variable unset.
 */
export const aiAvailable = () => process.env.CLOCK_AI_AVAILABLE !== 'false';

/** The site's AI budget. Where AI is not available it always reads as switched off. */
export const getBudget = async () => {
  const budget = { ...DEFAULT_BUDGET, ...((await get(keys.budget())) || {}) };
  return aiAvailable() ? budget : { ...budget, enabled: false };
};

/** Append-only audit entry. */
export const audit = (projectKey, entry) => {
  const at = new Date().toISOString();
  return set(keys.audit(projectKey, at), { at, ...entry });
};
