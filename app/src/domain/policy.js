/*
 * The fix-by policy: how many days a team gives itself to fix an accessibility
 * failure, by WCAG level and by how important the broken user journey is.
 *
 * This is the only place a fix-by date is computed. The model never sets a date.
 */
import { addDays, isDate } from './dates.js';
import { LEVELS } from './wcag.js';

export const TIERS = ['critical', 'core', 'other'];
export const CLOCK_STARTS = ['raised', 'confirmed'];
/** How the start of the clock is described in the reason shown beside every date. */
export const START_LABELS = {
  found: 'the day the audit found it',
  raised: 'the day it was raised',
  confirmed: 'the day it was confirmed',
};

/** Default policy, editable by a project admin. AAA has no date by default. */
export const DEFAULT_POLICY = Object.freeze({
  version: 1,
  target: 'AA',
  days: {
    critical: { A: 14, AA: 30, AAA: null },
    core: { A: 30, AA: 60, AAA: null },
    other: { A: 30, AA: 60, AAA: null },
  },
  journeys: [
    { key: 'sign-in', name: 'Sign in', tier: 'critical', components: [], labels: [] },
    { key: 'checkout', name: 'Checkout', tier: 'critical', components: [], labels: [] },
    { key: 'payment', name: 'Payment', tier: 'critical', components: [], labels: [] },
    { key: 'account', name: 'Account', tier: 'critical', components: [], labels: [] },
    { key: 'search', name: 'Search', tier: 'core', components: [], labels: [] },
    { key: 'product-page', name: 'Product page', tier: 'core', components: [], labels: [] },
    { key: 'cart', name: 'Cart', tier: 'core', components: [], labels: [] },
  ],
  scopeJql: 'labels in (accessibility, a11y)',
  // When the clock starts: 'raised' (the day the team first knew) or 'confirmed' (the day a
  // person confirmed the criterion). 'confirmed' suits a team taking on an old backlog.
  clockStartsAt: 'raised',
  fixedResolutions: ['Fixed', 'Done'],
  model: 'claude-haiku-5-5',
  suggestOnCreate: false,
});

const KEY_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** List of problems with a policy; empty when it is valid. */
export const validatePolicy = (p) => {
  const errors = [];
  if (!p || typeof p !== 'object') return ['Policy is missing.'];
  if (!LEVELS.includes(p.target)) errors.push('Target level must be A, AA or AAA.');
  for (const tier of TIERS) {
    for (const level of LEVELS) {
      const v = p.days?.[tier]?.[level];
      const ok = v === null || (Number.isInteger(v) && v >= 1 && v <= 3650);
      if (!ok) errors.push(`Days for ${level} on a ${tier} journey must be a whole number from 1 to 3650, or empty.`);
    }
  }
  const keys = new Set();
  for (const j of p.journeys || []) {
    if (!KEY_RE.test(j.key || '')) errors.push(`Journey key "${j.key}" must use lowercase letters, digits and hyphens.`);
    if (keys.has(j.key)) errors.push(`Journey key "${j.key}" is used twice.`);
    keys.add(j.key);
    if (!TIERS.includes(j.tier)) errors.push(`Journey "${j.key}" needs a tier: critical, core or other.`);
    if (!String(j.name || '').trim()) errors.push(`Journey "${j.key}" needs a name.`);
  }
  if (!String(p.scopeJql || '').trim()) errors.push('Scope JQL is required.');
  // Policies saved before this setting existed have no value; they keep the 'raised' rule.
  if (p.clockStartsAt !== undefined && !CLOCK_STARTS.includes(p.clockStartsAt)) {
    errors.push('The clock starts either when a bug is raised or when it is confirmed.');
  }
  if (!Array.isArray(p.fixedResolutions) || p.fixedResolutions.length === 0) {
    errors.push('List at least one resolution that counts as fixed.');
  }
  return errors;
};

/**
 * Which journey an issue belongs to.
 * A person's explicit choice wins; then a `journey-<key>` label; then a matching
 * label or component configured on the journey. Otherwise 'other'.
 */
export const journeyFor = (issue, policy, explicitKey) => {
  const journeys = policy.journeys || [];
  const byKey = (k) => journeys.find((j) => j.key === k);
  if (explicitKey && byKey(explicitKey)) return byKey(explicitKey);
  const labels = (issue.labels || []).map((l) => String(l).toLowerCase());
  const components = (issue.components || []).map((c) => String(c.name || c).toLowerCase());
  for (const l of labels) {
    if (l.startsWith('journey-') && byKey(l.slice(8))) return byKey(l.slice(8));
  }
  for (const j of journeys) {
    if ((j.labels || []).some((l) => labels.includes(String(l).toLowerCase()))) return j;
    if ((j.components || []).some((c) => components.includes(String(c).toLowerCase()))) return j;
  }
  return { key: 'other', name: 'Other', tier: 'other' };
};

/** Days allowed for a level on a tier, or null when the policy sets no date. */
export const daysFor = (policy, level, tier) => {
  const v = policy.days?.[tier]?.[level];
  return Number.isInteger(v) ? v : null;
};

/**
 * The day the clock starts for one bug, and why.
 *   - Policy 'confirmed': today, the day a person confirms the criterion.
 *   - Policy 'raised' (the default): the day the team first knew. That is the day an
 *     imported audit says it found the problem (`foundOn`), when that is a real date no
 *     later than the day the Jira issue was created; otherwise the day the issue was created.
 * All dates are 'YYYY-MM-DD'. Returns { date, from } where from is found, raised or confirmed.
 */
export const clockStartFor = ({ created, foundOn, today, policy }) => {
  if (policy?.clockStartsAt === 'confirmed') return { date: today, from: 'confirmed' };
  if (isDate(foundOn) && foundOn <= created) return { date: foundOn, from: 'found' };
  return { date: created, from: 'raised' };
};

/**
 * The fix-by date and the reason for it.
 * clockStart: 'YYYY-MM-DD', the day the clock starts (see clockStartFor).
 * clockFrom: optional 'found', 'raised' or 'confirmed'; adds the explanation to the reason.
 * extension: optional { days, reason, by } approved by a person.
 */
export const fixBy = ({ clockStart, clockFrom, level, tier, policy, extension }) => {
  if (!isDate(clockStart)) throw new Error('clockStart must be a YYYY-MM-DD date');
  const days = daysFor(policy, level, tier);
  if (days === null) {
    return { fixBy: null, days: null, reason: `No fix-by date: the policy sets none for Level ${level} on a ${tier} journey.` };
  }
  const extra = extension && Number.isInteger(extension.days) && extension.days > 0 ? extension.days : 0;
  const date = addDays(clockStart, days + extra);
  const base = `${days} days: Level ${level} on a ${tier} journey, ${policy.version ? `policy v${policy.version}` : 'default policy'}, counted from ${clockStart}${START_LABELS[clockFrom] ? ` (${START_LABELS[clockFrom]})` : ''}`;
  return {
    fixBy: date,
    days: days + extra,
    reason: extra ? `${base}, plus a ${extra}-day extension (${extension.reason})` : base,
  };
};

/**
 * Preview of what a policy change would do to existing dates, so a person can
 * confirm before anything changes. Each item: { key, from, to }.
 */
export const recomputePlan = (issues, newPolicy) =>
  issues
    .filter((i) => i.clock?.state === 'confirmed')
    .map((i) => {
      const journey = journeyFor(i, newPolicy, i.clock.journey);
      const next = fixBy({
        clockStart: i.clock.clockStart,
        clockFrom: i.clock.clockFrom,
        level: i.clock.level,
        tier: journey.tier,
        policy: newPolicy,
        extension: i.clock.extension,
      });
      return { key: i.key, from: i.clock.fixBy || null, to: next.fixBy };
    })
    .filter((c) => c.from !== c.to);
