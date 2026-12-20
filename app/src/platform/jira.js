/*
 * The only module that talks to Jira.
 *
 * Reads run as the signed-in user wherever there is one (UI resolvers, Rovo actions and
 * MCP tools wrap their work in readAsUser), so Jira's own permissions decide what each
 * person can see. Triggers, the daily check, the queue and the web triggers have no user
 * and read as the app. Writes are limited to exactly four things:
 *   1. its own field value ("Clock: fix by"),
 *   2. its own issue property ("clock"),
 *   3. comments,
 *   4. creating a new issue (bring-your-own-data import and the sample seed), as the
 *      signed-in user so Jira's own create permission applies, with only summary,
 *      description, labels and issue type.
 * There is no function here that can change priority, assignee, status, resolution
 * or any other field, and test/safety.test.js fails the build if any file outside
 * this one calls requestJira, or if this file gains another write route.
 */
import api, { route } from '@forge/api';
import { AsyncLocalStorage } from 'node:async_hooks';

const as = (who) => (who === 'user' ? api.asUser() : api.asApp());

/** Who reads Jira in the current call: 'user' inside readAsUser, otherwise 'app'. */
const readers = new AsyncLocalStorage();
const reader = () => readers.getStore() || 'app';

/** Run `fn` with every Jira read (search, issue) made as the signed-in user. */
export const readAsUser = (fn) => readers.run('user', fn);

/** GET a Jira REST route and return JSON; throws with the status and body on error. */
const getJson = async (who, r) => {
  const res = await as(who).requestJira(r, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Jira GET failed ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
};

/** Run a JQL search, following pagination tokens, up to `max` issues. */
export const searchIssues = async (jql, fields, { who = reader(), max = 1000, properties = [] } = {}) => {
  const out = [];
  let nextPageToken;
  do {
    const body = { jql, fields, properties, maxResults: 100, ...(nextPageToken ? { nextPageToken } : {}) };
    const res = await as(who).requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST', // a search, not a write: Jira's JQL search takes its query as a POST body
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`Jira search failed ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const page = await res.json();
    out.push(...(page.issues || []));
    nextPageToken = page.nextPageToken;
  } while (nextPageToken && out.length < max);
  return out.slice(0, max);
};

export const getIssue = (key, fields, who = reader()) =>
  getJson(who, route`/rest/api/3/issue/${key}?fields=${fields.join(',')}`);

export const getMyself = () => getJson('user', route`/rest/api/3/myself`);

export const getUsers = async (accountIds) => {
  if (!accountIds.length) return [];
  // `route` escapes plain strings, so repeated query parameters go in as URLSearchParams.
  const params = new URLSearchParams();
  for (const id of accountIds.slice(0, 200)) params.append('accountId', id);
  const page = await getJson('app', route`/rest/api/3/user/bulk?${params}`);
  return page.values || [];
};

/** Can the current user administer this project? Used before policy changes. */
export const canAdministerProject = async (projectKey) => {
  const res = await getJson(
    'user',
    route`/rest/api/3/mypermissions?projectKey=${projectKey}&permissions=ADMINISTER_PROJECTS,ADMINISTER`
  );
  return Boolean(res.permissions?.ADMINISTER_PROJECTS?.havePermission || res.permissions?.ADMINISTER?.havePermission);
};

/** Can the current user see this project in Jira? A project they cannot see answers false. */
export const canBrowseProject = async (projectKey) => {
  try {
    const res = await getJson('user', route`/rest/api/3/mypermissions?projectKey=${projectKey}&permissions=BROWSE_PROJECTS`);
    return Boolean(res.permissions?.BROWSE_PROJECTS?.havePermission);
  } catch {
    return false;
  }
};

/** Is the current user a Jira admin for the whole site? Used for site-wide settings (the AI switch). */
export const canAdministerJira = async () => {
  const res = await getJson('user', route`/rest/api/3/mypermissions?permissions=ADMINISTER`);
  return Boolean(res.permissions?.ADMINISTER?.havePermission);
};

/** Can the current user edit this issue? Used before extensions and journey changes. */
export const canEditIssue = async (issueKey) => {
  const res = await getJson('user', route`/rest/api/3/mypermissions?issueKey=${issueKey}&permissions=EDIT_ISSUES`);
  return Boolean(res.permissions?.EDIT_ISSUES?.havePermission);
};

export const getProject = (projectKey) => getJson('app', route`/rest/api/3/project/${projectKey}?expand=issueTypes`);

/** Find the app's own fix-by field id (customfield_NNNNN). Cached per invocation. */
let fixByFieldId;
export const findFixByField = async () => {
  if (fixByFieldId) return fixByFieldId;
  const page = await getJson('app', route`/rest/api/3/field/search?query=${'Clock: fix by'}`);
  const field = (page.values || []).find((f) => f.name === 'Clock: fix by' && String(f.schema?.custom || '').includes('clock-fix-by'));
  if (!field) throw new Error('The "Clock: fix by" field is missing. Reinstall the app.');
  fixByFieldId = field.id;
  return fixByFieldId;
};

/* ------------------------------------------------------------------ *
 * The four allowed writes.
 * ------------------------------------------------------------------ */

/** WRITE 1: the app's own date field. `date` is 'YYYY-MM-DD' or null to clear. */
export const writeFixBy = async (issueId, date) => {
  const fieldId = await findFixByField();
  const res = await api.asApp().requestJira(route`/rest/api/3/app/field/${fieldId}/value`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ updates: [{ issueIds: [Number(issueId)], value: date }] }),
  });
  if (!res.ok) throw new Error(`Writing the fix-by date failed ${res.status}: ${(await res.text()).slice(0, 300)}`);
};

/** WRITE 2: the app's own issue property `clock`. */
export const writeClockProperty = async (issueKey, value) => {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/properties/clock`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(value),
  });
  if (!res.ok) throw new Error(`Saving Conformance Clock data failed ${res.status}: ${(await res.text()).slice(0, 300)}`);
};

export const readClockProperty = async (issueKey) => {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/properties/clock`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Reading Conformance Clock data failed ${res.status}`);
  return (await res.json()).value;
};

/** WRITE 3: a plain-text comment, posted as the app. */
export const addComment = async (issueKey, text) => {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      body: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] },
    }),
  });
  if (!res.ok) throw new Error(`Posting the comment failed ${res.status}: ${(await res.text()).slice(0, 300)}`);
};

/**
 * WRITE 4: create an issue as the signed-in user. Only these four fields can be set;
 * anything else in `input` is ignored, so an import can never set priority or assignee.
 */
export const createIssue = async ({ projectKey, issueTypeId, summary, descriptionText, labels }) => {
  const fields = {
    project: { key: projectKey },
    issuetype: { id: String(issueTypeId) },
    summary: String(summary).slice(0, 250),
    labels: (labels || []).map((l) => String(l).replace(/\s+/g, '-')).slice(0, 10),
  };
  if (descriptionText) {
    fields.description = {
      type: 'doc',
      version: 1,
      content: String(descriptionText)
        .split(/\n{2,}/)
        .map((para) => ({ type: 'paragraph', content: [{ type: 'text', text: para.slice(0, 5000) }] })),
    };
  }
  const res = await api.asUser().requestJira(route`/rest/api/3/issue`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) throw new Error(`Creating the issue failed ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
};
