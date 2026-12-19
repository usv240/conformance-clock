/*
 * Load the Larkspur sample bugs into a project, once. Only in a project whose name says
 * "sample", so it can never fill a real backlog by mistake.
 */
import { createIssue, getProject, searchIssues, canAdministerProject, writeClockProperty } from '../platform/jira.js';
import { audit, rememberProject } from '../platform/store.js';
import { SAMPLE_BUGS } from '../seed/larkspur.js';
import { addDays, formatDate } from '../domain/dates.js';
import { pickBugType } from '../domain/issueType.js';

export const seedSample = async (projectKey, accountId) => {
  if (!(await canAdministerProject(projectKey))) throw new Error('Only a project admin can load sample data.');
  const project = await getProject(projectKey);
  if (!/sample/i.test(project.name)) {
    throw new Error('Sample data loads only into a project whose name contains "sample", so a real backlog is never touched.');
  }
  const bug = pickBugType(project.issueTypes);
  if (!bug) throw new Error('This space has no Bug, Task or other standard work type to create the bugs as. Add one in Space settings, Work types.');
  const existing = await searchIssues(`project = "${projectKey}" AND labels = "larkspur-sample"`, ['summary'], { max: 500 });
  const have = new Set(existing.map((i) => i.fields.summary));
  const created = [];
  const today = new Date().toISOString().slice(0, 10);
  for (const b of SAMPLE_BUGS) {
    const summary = `[Sample] ${b.summary}`;
    if (have.has(summary)) continue;
    // Two sample bugs were "found" some days ago, so the clock is already running for them.
    const foundOn = b.foundDaysAgo ? addDays(today, -b.foundDaysAgo) : null;
    const res = await createIssue({
      projectKey,
      issueTypeId: bug.id,
      summary,
      descriptionText: `${b.description}${foundOn ? `\n\nFound by the sample audit on ${formatDate(foundOn)}.` : ''}\n\nSample issue for the Conformance Clock demo (constructed). Modelled on a real public report: ${b.modelledOn}`,
      labels: ['accessibility', 'sample', 'larkspur-sample', `journey-${b.journey}`],
    });
    // The day the audit found the problem starts the fix-by clock once a person confirms it.
    if (foundOn) await writeClockProperty(res.key, { state: 'new', foundOn });
    created.push(res.key);
  }
  await rememberProject(projectKey);
  await audit(projectKey, { who: accountId, what: `load sample data (${created.length} new)` });
  return { created, skipped: SAMPLE_BUGS.length - created.length };
};
