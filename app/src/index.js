/*
 * Every function the manifest names is exported from here.
 *   handler            UI resolvers for the issue panel and project page
 *   onIssueCreated     product trigger (optional suggestions)
 *   dailySweep         scheduled trigger (daily)
 *   personalDataReport scheduled trigger (weekly)
 *   conformanceStatus  Rovo action and MCP tool
 *   explainFixByAction Rovo action and MCP tool
 *   publicStatement    web trigger: the published statement page
 *   developerApi       web trigger: the keyed developer API
 */
export { handler } from './handlers/resolvers.js';
export { onIssueCreated, onIssueUpdated, dailySweep, personalDataReport, jobConsumer } from './handlers/jobs.js';
export { conformanceStatus, explainFixByAction } from './handlers/actions.js';
export { publicStatement, developerApi } from './handlers/web.js';
