/*
 * Shared pieces for the issue panel and the project page.
 *
 * UI Kit renders Atlassian Design System components, so light and dark mode follow the
 * person's Jira theme with no work here. Everything below uses only @forge/react.
 */
import React from 'react';
import { invoke } from '@forge/bridge';
import { Tooltip, Pressable, Icon, Lozenge, SectionMessage, Text, Spinner, Inline, Stack, Button, xcss } from '@forge/react';

/**
 * Call a resolver. Resolvers answer { ok, data } or { ok: false, error, code }, so a
 * failure becomes an Error with a plain message the screen can show as it is.
 */
export const call = async (name, payload = {}) => {
  const res = await invoke(name, payload);
  if (!res || !res.ok) {
    const err = new Error(res?.error || 'That did not work. Try again.');
    err.code = res?.code || null;
    throw err;
  }
  return res.data;
};

const infoButton = xcss({
  padding: 'space.025',
  borderRadius: 'border.radius.100',
  backgroundColor: 'color.background.neutral.subtle',
  ':hover': { backgroundColor: 'color.background.neutral.subtle.hovered' },
});

/**
 * The "i" control beside every feature. The tooltip opens on hover and on keyboard focus;
 * the icon's label gives the button an accessible name ("About fix-by dates").
 */
export const Info = ({ topic, children }) => (
  <Tooltip content={children} position="top">
    <Pressable xcss={infoButton}>
      <Icon glyph="information-circle" label={`About ${topic}`} size="small" color="color.icon.subtle" />
    </Pressable>
  </Tooltip>
);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** '2026-12-22' -> '22 Dec 2026'. Calendar dates only, so no time zone can shift them. */
export const fmtDate = (iso) => {
  if (!iso) return '';
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
};

/** Whole days from one calendar date to another (negative when `to` is earlier). */
export const daysFrom = (from, to) => {
  const a = Date.UTC(...from.split('-').map((n, i) => (i === 1 ? Number(n) - 1 : Number(n))));
  const b = Date.UTC(...to.split('-').map((n, i) => (i === 1 ? Number(n) - 1 : Number(n))));
  return Math.round((b - a) / 86400000);
};

/** The lozenge for how long is left before a fix-by date. */
export const DueLozenge = ({ fixBy, today }) => {
  if (!fixBy) return null;
  const d = daysFrom(today, fixBy);
  if (d < 0) return <Lozenge appearance="removed" isBold>{`Overdue ${-d} ${-d === 1 ? 'day' : 'days'}`}</Lozenge>;
  if (d === 0) return <Lozenge appearance="removed">Due today</Lozenge>;
  if (d <= 7) return <Lozenge appearance="moved">{`Due in ${d} ${d === 1 ? 'day' : 'days'}`}</Lozenge>;
  return <Lozenge appearance="default">{`${d} days left`}</Lozenge>;
};

export const STATE_LABEL = {
  new: { text: 'Not assessed', appearance: 'default' },
  suggested: { text: 'Not assessed', appearance: 'default' },
  confirmed: { text: 'Confirmed failure', appearance: 'inprogress' },
  'not-a-failure': { text: 'Not a failure', appearance: 'success' },
};

/** `fixed` comes from the server, which applies the policy's list of resolutions that count as fixed. */
export const StateLozenge = ({ state, fixed }) => {
  if (state === 'confirmed' && fixed) return <Lozenge appearance="success">Fixed</Lozenge>;
  const s = STATE_LABEL[state] || STATE_LABEL.new;
  return <Lozenge appearance={s.appearance}>{s.text}</Lozenge>;
};

export const LevelLozenge = ({ level }) => (level ? <Lozenge appearance="new">{`Level ${level}`}</Lozenge> : null);

/** A failed call, shown in place. AI_OFF and BUDGET_REACHED read as information, not errors. */
export const ErrorNote = ({ error, onDismiss }) => {
  if (!error) return null;
  const calm = ['AI_OFF', 'BUDGET_REACHED'].includes(error.code);
  return (
    <SectionMessage appearance={calm ? 'information' : 'error'} title={calm ? 'AI suggestions are not available right now' : 'That did not work'}>
      <Stack space="space.100">
        <Text>{error.message}</Text>
        {/* A plain button: SectionMessage `actions` needs SectionMessageAction elements, and objects crash the render. */}
        {onDismiss ? (
          <Inline>
            <Button appearance="subtle" spacing="compact" onClick={onDismiss}>Dismiss</Button>
          </Inline>
        ) : null}
      </Stack>
    </SectionMessage>
  );
};

export const Loading = ({ label = 'Loading' }) => (
  <Inline space="space.100" alignBlock="center">
    <Spinner size="small" label={label} />
    <Text color="color.text.subtle">{`${label}...`}</Text>
  </Inline>
);

/** Title-case a journey key for display when the policy has no name for it. */
export const journeyName = (journeys, key) => journeys?.find((j) => j.key === key)?.name || (key === 'other' ? 'Other' : key || '');
