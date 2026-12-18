/*
 * Clock tab: every in-scope issue with its state, criterion, journey and fix-by date.
 * Sorted by fix-by date by default, so the most urgent work is at the top.
 */
import React, { useState } from 'react';
import { Stack, Inline, Text, Link, DynamicTable, Select, Label, Lozenge, Button } from '@forge/react';
import { Info, fmtDate, DueLozenge, StateLozenge, journeyName } from '../shared.jsx';
import { INFO } from '../copy.js';

const FILTERS = [
  { label: 'All on the clock', value: 'all' },
  { label: 'Open confirmed failures', value: 'open' },
  { label: 'Not assessed', value: 'unassessed' },
  { label: 'Overdue or due within 7 days', value: 'urgent' },
];

export const ClockTab = ({ clock, journeys, reload }) => {
  const [filter, setFilter] = useState('all');
  const daysLeft = (r) => (r.fixBy ? Math.round((Date.parse(r.fixBy) - Date.parse(clock.today)) / 86400000) : null);
  const open = (r) => r.state === 'confirmed' && !r.fixed;
  const rows = clock.rows.filter((r) => {
    if (filter === 'open') return open(r);
    if (filter === 'unassessed') return r.state === 'new' || r.state === 'suggested';
    if (filter === 'urgent') return open(r) && daysLeft(r) !== null && daysLeft(r) <= 7;
    return true;
  });

  return (
    <Stack space="space.200">
      <Inline spread="space-between" alignBlock="end" shouldWrap>
        <Stack space="space.050">
          <Label labelFor="clock-filter">Show</Label>
          <Select inputId="clock-filter" options={FILTERS} value={FILTERS.find((f) => f.value === filter)} onChange={(o) => setFilter(o ? o.value : 'all')} />
        </Stack>
        <Inline space="space.100" alignBlock="center">
          <Text size="small" color="color.text.subtle">{`${rows.length} of ${clock.rows.length} issues. ${clock.policyVersion ? `Policy version ${clock.policyVersion}` : 'Default policy'}. In JQL: "Clock: fix by" <= endOfWeek()`}</Text>
          <Info topic="fix-by dates">{INFO.fixBy}</Info>
          <Button appearance="subtle" onClick={reload}>Refresh</Button>
        </Inline>
      </Inline>
      <DynamicTable
        defaultSortKey="fixBy"
        defaultSortOrder="ASC"
        rowsPerPage={25}
        emptyView={<Text>No issues match this view.</Text>}
        head={{
          cells: [
            { key: 'key', content: 'Issue', isSortable: true },
            { key: 'summary', content: 'Summary' },
            { key: 'state', content: 'State', isSortable: true },
            { key: 'criterion', content: 'Criterion', isSortable: true },
            { key: 'journey', content: 'Journey', isSortable: true },
            { key: 'fixBy', content: 'Fix by', isSortable: true },
          ],
        }}
        rows={rows.map((r) => ({
          key: r.key,
          cells: [
            { key: r.key, content: <Link href={`/browse/${r.key}`}>{r.key}</Link> },
            { key: r.summary, content: r.summary },
            { key: r.state, content: <StateLozenge state={r.state} fixed={r.fixed} /> },
            { key: r.criterion || 'zz', content: r.criterion ? `${r.criterion} (${r.level})` : '' },
            { key: r.journey || 'zz', content: journeyName(journeys, r.journey) },
            {
              key: open(r) ? r.fixBy || '9999' : `9999${r.key}`,
              content: r.fixBy ? (
                <Inline space="space.075" alignBlock="center" shouldWrap>
                  <Text>{fmtDate(r.fixBy)}</Text>
                  {open(r) ? <DueLozenge fixBy={r.fixBy} today={clock.today} /> : null}
                  {r.extended ? <Lozenge appearance="moved">Extended</Lozenge> : null}
                </Inline>
              ) : '',
            },
          ],
        }))}
      />
    </Stack>
  );
};
