/*
 * Overview tab: what the app does, why, how, what was measured, and which Forge pieces it uses.
 * The first thing a project admin (or a judge) sees. Live counts come from the clock view.
 */
import React, { useState } from 'react';
import { Stack, Inline, Text, Heading, Link, List, ListItem, DynamicTable, SectionMessage, Button, Lozenge } from '@forge/react';
import { Info, fmtDate, daysFrom } from '../shared.jsx';
import { INFO, MODULES } from '../copy.js';

// Each row: where, what was counted, and how (with the limit). Scripts and data: conformance-clock/data and evidence.
const EVIDENCE = [
  [
    "Atlassian's public Jira",
    'Confluence accessibility bugs given a due date: 6.8% still open (5 of 73). Without one: 67.9% (38 of 56). Across all products: 7.1% (6 of 84) against 38.2% (184 of 482 created from 2024).',
    '567 accessibility bugs created 22 Dec 2023 to 4 Dec 2026. 73 of the 84 dated bugs are in Confluence, so the comparison inside Confluence is the fair one. 62 undated bugs have no accessibility word in the text; without them, 37.1% are still open (156 of 420). An association, not proof: 59 of the 84 were dated when raised, perhaps because a fix was already planned.',
  ],
  [
    "Atlassian's public Jira",
    'Already High or Highest 47.5% of the time (155 of 326), yet 30.1% still open against 19.4% of other bugs.',
    'A separate pull of 360 accessibility bugs from 2020 to 2025; other bugs matched by product and year. This is why the app never touches priority.',
  ],
  [
    'Mozilla Bugzilla',
    'Serious (S1 or S2) accessibility bugs: 17.3% still open (29 of 168) against 2.8% of other S1 or S2 bugs. Median 24.5 days to fix, against 10 in a random sample of other S1 or S2 bugs (n = 646).',
    'From 2020. The 2.8% re-weights other bugs to the same product and year mix; the 10 days is not re-weighted. Accessibility bugs found by keyword, so a few may be mislabelled.',
  ],
  [
    'VS Code on GitHub',
    'Bugs given the accessibility-sla label (72 since 14 Oct 2021): closed a median 11 days after the label, 51 of 72 (71%) within 30 days.',
    'One project, with no matched group of the same bugs without the label.',
  ],
];

/** The first open confirmed failure by fix-by date, for the finding line. */
const nextDue = (rows) =>
  rows
    .filter((r) => r.state === 'confirmed' && r.fixBy && !r.fixed)
    .sort((a, b) => String(a.fixBy).localeCompare(String(b.fixBy)))[0];

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * One headline figure: a small grey label over a large number. These are type, not tiles:
 * no box, no icon, so the four of them read as one line of facts about the clock.
 */
const Figure = ({ label, value, info }) => (
  <Stack space="space.050">
    <Inline space="space.050" alignBlock="center">
      <Text size="small" color="color.text.subtle">{label}</Text>
      {info}
    </Inline>
    <Heading size="large" as="h3">{String(value)}</Heading>
  </Stack>
);

/**
 * Where every open confirmed failure stands against its date, plus the bugs nobody has assessed.
 * Overdue, due within 7 days and later add up to the open confirmed failures in the headline.
 */
const Figures = ({ c }) => {
  const later = Math.max(0, c.open - c.overdue - c.due7);
  return (
    <Inline space="space.600" shouldWrap>
      <Figure label="Overdue" value={c.overdue} info={<Info topic="overdue failures">{INFO.overdue}</Info>} />
      <Figure label="Due within 7 days" value={c.due7} info={<Info topic="failures due within 7 days">{INFO.dueSoon}</Info>} />
      <Figure label="Due later" value={later} info={<Info topic="failures due later">{INFO.dueLater}</Info>} />
      <Figure label="Not assessed yet" value={c.notAssessed} info={<Info topic="bugs not assessed yet">{INFO.notAssessed}</Info>} />
    </Inline>
  );
};

/** The screen's one finding: can the statement say "fully conformant", and what is due next. */
const Finding = ({ clock, goTo }) => {
  const next = nextDue(clock.rows);
  const c = clock.counts;
  const lockedBy = [
    c.open ? plural(c.open, 'open confirmed failure', 'open confirmed failures') : null,
    c.notAssessed ? `${plural(c.notAssessed, 'bug', 'bugs')} not assessed yet` : null,
  ].filter(Boolean).join(' and ');
  const headline = clock.fullyPossible
    ? `No open confirmed failures and nothing left to assess at Level ${clock.target}: the statement can say fully conformant`
    : `Fully conformant is locked by ${lockedBy}`;
  // The most urgent bug, named beside the action: the soonest fix-by date among open confirmed failures.
  const left = next ? daysFrom(clock.today, next.fixBy) : null;
  const when = left === null ? '' : left < 0 ? `overdue ${plural(-left, 'day', 'days')}` : left === 0 ? 'due today' : `due in ${plural(left, 'day', 'days')}`;
  const urgent = next ? `WCAG ${next.criterion}, Level ${next.level}, fix by ${fmtDate(next.fixBy)}, ${when}.` : null;
  const settled = Math.max(0, c.inScope - c.open - c.notAssessed);
  const total = `${plural(c.inScope, 'bug', 'bugs')} on the clock in all${settled ? `, ${settled} of them fixed or not a WCAG failure` : ''}.`;
  return (
    <Stack space="space.150">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        {clock.fullyPossible ? <Lozenge appearance="success">Can claim fully conformant</Lozenge> : <Lozenge appearance="moved">Fully conformant locked</Lozenge>}
        {clock.statement?.version ? (
          clock.statement.needsReview ? <Lozenge appearance="removed">{`Statement v${clock.statement.version} needs review`}</Lozenge> : <Lozenge appearance="success">{`Statement v${clock.statement.version} matches Jira`}</Lozenge>
        ) : (
          <Lozenge>No statement published</Lozenge>
        )}
        <Text size="small" color="color.text.subtle">{`${fmtDate(clock.today)}, target WCAG 2.2 Level ${clock.target}`}</Text>
      </Inline>
      <Heading size="medium" as="h2">{headline}</Heading>
      {c.inScope ? <Figures c={c} /> : null}
      {next ? (
        <Inline space="space.100" alignBlock="baseline" shouldWrap>
          <Text>Most urgent:</Text>
          <Link href={`/browse/${next.key}`}>{next.key}</Link>
          <Text>{urgent}</Text>
        </Inline>
      ) : null}
      <Text size="small" color="color.text.subtle">{total}</Text>
      <Inline space="space.100">
        <Button appearance="primary" onClick={() => goTo('clock')}>Open the clock</Button>
        <Button onClick={() => goTo('statement')}>Open the statement</Button>
      </Inline>
      {c.inScope === 0 ? (
        <SectionMessage appearance="information" title="Nothing is on the clock yet">
          <Stack space="space.100">
            <Text>Label accessibility bugs with "accessibility", import an audit, or load the sample bugs to try it.</Text>
            <Inline space="space.100">
              <Button onClick={() => goTo('import')}>Import or load sample data</Button>
            </Inline>
          </Stack>
        </SectionMessage>
      ) : null}
    </Stack>
  );
};

/** The research behind fix-by dates, folded so the product leads the tab. */
const Research = () => {
  const [open, setOpen] = useState(false);
  return (
    <Stack space="space.100">
      <Inline space="space.100" alignBlock="center">
        <Button appearance="subtle" onClick={() => setOpen(!open)}>{open ? 'Hide the research behind dates' : 'Why dates: the research behind them'}</Button>
        <Info topic="the evidence">{INFO.evidence}</Info>
      </Inline>
      {open ? (
        <Stack space="space.100">
          <Heading size="small" as="h3">Why a date, and not a priority: measured on public trackers</Heading>
          <DynamicTable
            head={{ cells: [{ key: 'w', content: 'Where' }, { key: 'r', content: 'What we counted' }, { key: 'm', content: 'Method and limits' }] }}
            rows={EVIDENCE.map(([w, r, m]) => ({ key: w, cells: [{ key: 'w', content: w }, { key: 'r', content: r }, { key: 'm', content: m }] }))}
          />
          <Text size="small" color="color.text.subtle">
            The European Accessibility Act has applied since 28 June 2025, and the EU model accessibility statement (Decision 2018/1523) must be
            kept up to date. A statement that claims more than the backlog shows is a liability.
          </Text>
        </Stack>
      ) : null}
    </Stack>
  );
};

/** How the app is built, folded like the research so the product leads the tab. */
const BuiltOn = () => {
  const [open, setOpen] = useState(false);
  return (
    <Stack space="space.100">
      <Inline space="space.100" alignBlock="center">
        <Button appearance="subtle" onClick={() => setOpen(!open)}>{open ? 'Hide how it is built' : 'How it is built on Atlassian Forge'}</Button>
      </Inline>
      {open ? (
        <Stack space="space.100">
          <DynamicTable
            head={{ cells: [{ key: 'w', content: 'Part' }, { key: 'm', content: 'Forge module' }, { key: 'd', content: 'What it does here' }] }}
            rows={MODULES.map(([w, m, d]) => ({ key: m, cells: [{ key: 'w', content: w }, { key: 'm', content: m }, { key: 'd', content: d }] }))}
          />
          <Text size="small" color="color.text.subtle">
            Sources: jira.atlassian.com public issues, Mozilla Bugzilla, the VS Code GitHub tracker, and the W3C WCAG 2.2 quick reference for the criterion text.{' '}
            <Link href="https://www.w3.org/WAI/standards-guidelines/wcag/" openNewTab>WCAG overview (W3C)</Link>
          </Text>
        </Stack>
      ) : null}
    </Stack>
  );
};

export const Overview = ({ clock, goTo }) => (
  <Stack space="space.400">
    {clock ? <Finding clock={clock} goTo={goTo} /> : null}

    <Stack space="space.100">
      <Heading size="small" as="h3">What Conformance Clock does</Heading>
      <Text>
        It gives each confirmed accessibility bug a fix-by date from its WCAG level and the user journey it breaks, then keeps your public
        accessibility statement in line with what Jira shows. A person confirms every criterion and signs every statement row. Code sets the
        dates. Priority is never touched.
      </Text>
    </Stack>

    <Stack space="space.100">
      <Heading size="small" as="h3">How it works</Heading>
      <List type="ordered">
        <ListItem><Text>A bug with the accessibility label is on the clock. Open it and use the Conformance Clock panel.</Text></ListItem>
        <ListItem><Text>A person picks the WCAG criterion it fails and the journey. AI suggestions are optional and off by default; their measured accuracy is on the Health tab.</Text></ListItem>
        <ListItem><Text>Code sets the fix-by date from the policy and writes it to the read-only "Clock: fix by" field.</Text></ListItem>
        <ListItem><Text>Once a day the app comments when a date is near or passed and checks the published statement.</Text></ListItem>
        <ListItem><Text>The statement lists every open failure; an admin signs each row, then publishes a frozen version.</Text></ListItem>
        <ListItem><Text>Rovo agents, MCP clients and the developer API can ask whether a journey is clear to ship.</Text></ListItem>
      </List>
    </Stack>

    <Research />

    <BuiltOn />
  </Stack>
);
