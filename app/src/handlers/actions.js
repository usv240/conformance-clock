/*
 * Rovo actions, also exposed as MCP tools through the rovo:mcp module.
 * They return facts. They never block a deployment and never change anything.
 * Every Jira read runs as the person asking (readAsUser), so they see only what Jira lets them see.
 */
import { status, explainFixBy } from '../services/clock.js';
import { getProjects } from '../platform/store.js';
import { readAsUser, canBrowseProject } from '../platform/jira.js';
import { log, logError } from '../platform/log.js';

/**
 * Which project the question is about: the one named, else the one the person has open,
 * else the first project that uses the app and that the person can see in Jira. `assumed` is
 * true for that last case, so the answer can say which project it picked. Projects the person
 * cannot see are never named.
 */
const projectFrom = async (payload) => {
  const explicit = String(payload?.project || '').trim().toUpperCase();
  if (explicit) return { project: explicit, assumed: false };
  const fromContext = payload?.context?.jira?.projectKey;
  if (fromContext) return { project: fromContext, assumed: false };
  const visible = [];
  for (const key of await getProjects()) if (await canBrowseProject(key)) visible.push(key);
  return { project: visible[0] || null, assumed: true, others: visible.slice(1) };
};

export const conformanceStatus = async (payload) => {
  try {
    const { project, assumed, others = [] } = await projectFrom(payload);
    if (!project) return { error: 'No project you can see in Jira uses Conformance Clock yet. Name a project, or open the Conformance Clock project page and save a policy first.' };
    log('action.status', { project, journey: payload?.journey || 'all', assumed });
    const answer = await readAsUser(() => status(project, payload?.journey));
    if (!assumed) return answer;
    // No project was named and none was open: say which one this answer is about.
    return {
      ...answer,
      projectNote: `No project was named, so this answer is for ${project}.${others.length ? ` Conformance Clock is also used in ${others.join(', ')}; name one to ask about it.` : ''}`,
    };
  } catch (err) {
    logError('action.status', err);
    return { error: String(err.message || err) };
  }
};

export const explainFixByAction = async (payload) => {
  try {
    const key = String(payload?.issueKey || '').trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9_]+-\d+$/.test(key)) return { error: 'Give an issue key such as CLOCK-12.' };
    return await readAsUser(() => explainFixBy(key));
  } catch (err) {
    logError('action.explain', err);
    return { error: String(err.message || err) };
  }
};
