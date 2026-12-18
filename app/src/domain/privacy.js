/*
 * Personal data rules. Pure functions: no Jira, no storage.
 *
 * The only personal data Conformance Clock keeps is the Atlassian account ID of the person
 * who did something: signed a statement row, published a version, confirmed a bug, saved a
 * policy, created an API key, and so on. It keeps no names, emails or avatars.
 *
 * Atlassian asks apps that keep account IDs to report them on a schedule and to erase the
 * IDs of accounts that have been closed. These functions find the IDs in any stored value
 * and replace the closed ones. services/privacy.js does the reading, reporting and writing.
 */

/**
 * Every field name under which the app stores an account ID.
 * test/privacy.test.js fails the build if the source stores an account ID under a name
 * that is not on this list, so a new field cannot be forgotten here.
 */
export const ID_FIELDS = Object.freeze([
  'signedBy', // statement row: who signed it
  'publishedBy', // published statement version
  'who', // audit log entry
  'createdBy', // developer API key record
  'startedBy', // measured suggestion run
  'suggestedBy', // issue property: who asked for suggestions
  'confirmedBy', // issue property: who confirmed the criterion
  'decidedBy', // issue property: who marked "not a WCAG failure"
  'savedBy', // policy
  'by', // issue property: who extended a fix-by date
]);

/** What a closed account's ID is replaced with. It is not an account ID, so it is never reported. */
export const CLOSED_ACCOUNT = 'closed-account';

/** The name shown where a closed account signed something. */
export const CLOSED_ACCOUNT_NAME = 'a former team member';

// Atlassian account IDs are letters, digits, colons and hyphens: one run (older accounts),
// "712020:" and a UUID (newer accounts), or "qm:" and two parts (portal-only customers).
// The app's own markers ("app:on-create", "closed-account") are not account IDs.
const LOOKS_LIKE_ID = /^[A-Za-z0-9:-]{16,128}$/;
export const isAccountId = (v) =>
  typeof v === 'string' && LOOKS_LIKE_ID.test(v) && !v.startsWith('app:') && v !== CLOSED_ACCOUNT;

/** Add every account ID found anywhere inside `value` to the set `into`, and return it. */
export const collectIds = (value, into = new Set()) => {
  if (Array.isArray(value)) {
    for (const v of value) collectIds(v, into);
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (ID_FIELDS.includes(k) && isAccountId(v)) into.add(v);
      else collectIds(v, into);
    }
  }
  return into;
};

/**
 * A copy of `value` with every closed account's ID replaced by CLOSED_ACCOUNT.
 * Returns { value, changed }. Nothing else in the value is touched: a signed row stays
 * signed, and its text, criterion and date are the same.
 */
export const eraseIds = (value, closed) => {
  let changed = false;
  const walk = (v) => {
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      return Object.fromEntries(
        Object.entries(v).map(([k, x]) => {
          if (ID_FIELDS.includes(k) && typeof x === 'string' && closed.has(x)) {
            changed = true;
            return [k, CLOSED_ACCOUNT];
          }
          return [k, walk(x)];
        })
      );
    }
    return v;
  };
  const next = walk(value);
  return { value: changed ? next : value, changed };
};

/**
 * The list to send to Atlassian: each stored account ID with the time the app first
 * stored it, or last heard that the account had changed.
 * `seen` is { accountId: ISO time } from earlier runs.
 */
export const toReport = (ids, seen, now) =>
  [...ids].sort().map((accountId) => ({ accountId, updatedAt: seen?.[accountId] || now }));

/**
 * The `seen` map after a run: IDs still stored keep their time, new IDs and accounts
 * Atlassian says were updated get `now`, and closed or no-longer-stored IDs are dropped.
 * `erased` is false when a closed account could not be removed everywhere; its ID is then
 * still stored, so it keeps its time and is reported again on the next run.
 */
export const nextSeen = (ids, seen, updates, now, erased = true) => {
  const status = new Map((updates || []).map((u) => [u.accountId, u.status]));
  const out = {};
  for (const id of ids) {
    if (status.get(id) === 'closed' && erased) continue;
    out[id] = status.get(id) === 'updated' ? now : seen?.[id] || now;
  }
  return out;
};
