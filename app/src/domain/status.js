/*
 * The answer behind the `conformance-status` Rovo action and MCP tool, and the
 * public developer API. Facts only: it never blocks a deployment.
 */
import { daysBetween } from './dates.js';
import { journeyFor } from './policy.js';
import { openFailures, unassessedIssues, conformanceOptions, staleness } from './statement.js';
import { WCAG22 } from './wcag.js';

export const conformanceStatus = ({ issues, policy, published, today, journey }) => {
  const want = String(journey || '').trim().toLowerCase();
  const all = openFailures(issues, policy);
  const inJourney = want
    ? all.filter((i) => journeyFor(i, policy, i.clock.journey).key === want)
    : all;
  const failures = inJourney
    .map((i) => ({
      key: i.key,
      summary: i.summary,
      criterion: i.clock.criterion,
      criterionName: WCAG22[i.clock.criterion]?.name || '',
      level: i.clock.level,
      journey: journeyFor(i, policy, i.clock.journey).key,
      fixBy: i.clock.fixBy || null,
      daysLeft: i.clock.fixBy ? daysBetween(today, i.clock.fixBy) : null,
    }))
    .sort((a, b) => (a.fixBy || '9999') .localeCompare(b.fixBy || '9999'));
  const stale = staleness(published, all, today);
  return {
    journey: want || 'all',
    asOf: today,
    target: policy.target,
    openConfirmedFailures: failures.length,
    overdue: failures.filter((f) => f.daysLeft !== null && f.daysLeft < 0).length,
    dueWithin7Days: failures.filter((f) => f.daysLeft !== null && f.daysLeft >= 0 && f.daysLeft <= 7).length,
    notAssessed: unassessedIssues(issues, policy).length,
    fullyConformantPossible: conformanceOptions(all, policy.target, unassessedIssues(issues, policy)).fully.allowed,
    failures,
    statement: published
      ? { version: published.n, status: published.status, publishedAt: published.publishedAt, needsReview: stale.length > 0, reasons: stale.map((s) => s.text) }
      : { version: null, status: null, publishedAt: null, needsReview: false, reasons: [] },
    note: 'Only person-confirmed failures are counted. Bugs not assessed yet also keep "fully conformant" locked. Fix-by dates come from the team policy, not from AI.',
  };
};
