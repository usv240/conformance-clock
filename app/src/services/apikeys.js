/*
 * Developer API keys. A project admin creates a key; it is shown once and only its
 * SHA-256 hash is stored. Each key is limited to one project and 60 calls a minute.
 */
import { createHash, randomBytes } from 'node:crypto';
import { canAdministerProject } from '../platform/jira.js';
import { keys, get, set, audit } from '../platform/store.js';

export const RATE_PER_MINUTE = 60;
const hash = (k) => createHash('sha256').update(k).digest('hex');

export const createKey = async (projectKey, label, accountId) => {
  if (!(await canAdministerProject(projectKey))) throw new Error('Only a project admin can create API keys.');
  const raw = `cc_${randomBytes(24).toString('base64url')}`;
  const h = hash(raw);
  const record = { project: projectKey, label: String(label || 'Untitled key').slice(0, 60), createdBy: accountId, createdAt: new Date().toISOString(), count: 0, lastUsedAt: null, revoked: false, prefix: raw.slice(0, 7) };
  await set(keys.apiKey(h), record);
  const index = (await get(keys.apiKeyIndex(projectKey))) || [];
  await set(keys.apiKeyIndex(projectKey), [...index, h]);
  await audit(projectKey, { who: accountId, what: `create API key "${record.label}"` });
  return { key: raw, ...record };
};

export const listKeys = async (projectKey) => {
  const index = (await get(keys.apiKeyIndex(projectKey))) || [];
  const records = await Promise.all(index.map(async (h) => ({ id: h.slice(0, 16), ...(await get(keys.apiKey(h))) })));
  return records.filter((r) => r.project);
};

export const revokeKey = async (projectKey, id, accountId) => {
  if (!(await canAdministerProject(projectKey))) throw new Error('Only a project admin can revoke API keys.');
  const index = (await get(keys.apiKeyIndex(projectKey))) || [];
  const h = index.find((x) => x.startsWith(id));
  if (!h) throw new Error('Key not found.');
  const rec = await get(keys.apiKey(h));
  await set(keys.apiKey(h), { ...rec, revoked: true });
  await audit(projectKey, { who: accountId, what: `revoke API key "${rec.label}"` });
};

/**
 * Check a key from a web request. Returns { ok, project } or { ok: false, status, error }.
 */
export const verifyKey = async (raw) => {
  if (!raw || !String(raw).startsWith('cc_')) return { ok: false, status: 401, error: 'Send your key in the x-clock-key header.' };
  const h = hash(String(raw));
  const rec = await get(keys.apiKey(h));
  if (!rec || rec.revoked) return { ok: false, status: 401, error: 'This key is not valid or was revoked.' };
  const minute = new Date().toISOString().slice(0, 16);
  const used = (await get(keys.rate(h, minute))) || 0;
  if (used >= RATE_PER_MINUTE) return { ok: false, status: 429, error: `Limit is ${RATE_PER_MINUTE} calls a minute.` };
  await set(keys.rate(h, minute), used + 1, 120);
  await set(keys.apiKey(h), { ...rec, count: (rec.count || 0) + 1, lastUsedAt: new Date().toISOString() });
  return { ok: true, project: rec.project };
};
