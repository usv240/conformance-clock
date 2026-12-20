/*
 * Health tab: is the app doing its job?
 *   - last daily check, with a "run now" button
 *   - AI on or off, and today's spend against the $1.00 cap
 *   - the weekly personal data report: when it last ran and what it found
 *   - the measured suggestion run (billed, admin only, one button)
 *   - the audit log
 */
import React, { useEffect, useState } from 'react';
import { Stack, Inline, Text, Heading, Toggle, Label, LoadingButton, DynamicTable, ProgressBar, SectionMessage } from '@forge/react';
import { call, Info, fmtDate, ErrorNote, Loading } from '../shared.jsx';
import { INFO } from '../copy.js';

const when = (iso) => (iso ? `${fmtDate(iso)}, ${String(iso).slice(11, 16)} UTC` : 'never');
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export const HealthTab = ({ onChanged }) => {
  const [view, setView] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState('');

  const [acc, setAcc] = useState(null);
  // While a personal data report started here is running: { before } holds the time of the
  // result that was on screen when it was started. null when none is running.
  const [privacyStarted, setPrivacyStarted] = useState(null);
  const load = () =>
    Promise.all([call('health'), call('accuracy')])
      .then(([h, a]) => { setView(h); setAcc(a); })
      .catch(setError);
  useEffect(() => { load(); }, []);
  // The report runs in the background, so after it is started this tab asks for the result
  // every 5 seconds, for up to a minute, and stops as soon as a newer result is there.
  useEffect(() => {
    if (!privacyStarted) return undefined;
    let tries = 0;
    const timer = setInterval(async () => {
      tries += 1;
      try {
        const h = await call('health');
        setView(h);
        // A result with a different time is the new one. Both times come from the server,
        // so a wrong clock on this computer does not matter.
        if (String(h.privacy?.last?.at || '') !== privacyStarted.before || tries >= 12) {
          clearInterval(timer);
          setPrivacyStarted(null);
        }
      } catch (e) {
        clearInterval(timer);
        setPrivacyStarted(null);
        setError(e);
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [privacyStarted]);
  if (!view) return error ? <ErrorNote error={error} /> : <Loading label="Loading health" />;

  const act = async (what, fn) => {
    setBusy(what);
    setError(null);
    try {
      await fn();
      await load();
    } catch (e) {
      setError(e);
    } finally {
      setBusy('');
    }
  };
  const h = view.health;
  const pd = view.privacy?.last;
  const share = view.ai.capUsd ? Math.min(1, view.ai.spentTodayUsd / view.ai.capUsd) : 0;

  return (
    <Stack space="space.300">
      <ErrorNote error={error} onDismiss={() => setError(null)} />

      <Stack space="space.100">
        <Inline space="space.050" alignBlock="center">
          <Heading size="small" as="h3">Daily check</Heading>
          <Info topic="the daily check">{INFO.sweep}</Info>
        </Inline>
        <Text>{h ? `Last run ${when(h.lastSweep)}: ${count(h.checked, 'issue', 'issues')} checked, ${count(h.open, 'open failure', 'open failures')}, ${count(h.commented, 'reminder comment', 'reminder comments')}${h.held ? `, ${h.held} more held for the next run` : ''}.` : 'Not run yet for this project. It runs once a day once a bug is confirmed, sample data is loaded or a policy is saved.'}</Text>
        {h?.errors?.length ? (
          <SectionMessage appearance="warning" title="Some reminders were not posted">
            <Stack space="space.050">{h.errors.map((e) => <Text key={e}>{e}</Text>)}</Stack>
          </SectionMessage>
        ) : null}
        <Inline>
          <LoadingButton isLoading={busy === 'sweep'} isDisabled={!view.canRunCheck} onClick={() => act('sweep', async () => { await call('sweepNow'); onChanged(); })}>Run the check now</LoadingButton>
        </Inline>
        {!view.canRunCheck ? <Text size="small" color="color.text.subtle">The check can post reminder comments, so only a project admin can run it by hand.</Text> : null}
      </Stack>

      <Stack space="space.100">
        <Inline space="space.050" alignBlock="center">
          <Heading size="small" as="h3">AI suggestions and spending</Heading>
          <Info topic="AI spending">{INFO.aiSpend}</Info>
        </Inline>
        <Inline space="space.100" alignBlock="center">
          <Toggle id="ai-on" isChecked={view.ai.enabled} isDisabled={busy === 'ai' || !view.ai.canSwitch} onChange={() => act('ai', () => call('setAi', { enabled: !view.ai.enabled }))} />
          <Label labelFor="ai-on">{view.ai.enabled ? 'AI suggestions are on for this site' : 'AI suggestions are off for this site'}</Label>
        </Inline>
        {view.ai.available === false
          ? <Text size="small" color="color.text.subtle">This copy of Conformance Clock does not include AI suggestions. A person picks every criterion, as with AI off.</Text>
          : !view.ai.canSwitch ? <Text size="small" color="color.text.subtle">This switch and its daily limit cover the whole site, so only a Jira admin can change it.</Text> : null}
        <ProgressBar value={share} ariaLabel="AI spend today against the daily cap" />
        <Text size="small" color="color.text.subtle">
          {`Today (UTC): $${view.ai.spentTodayUsd.toFixed(4)} of $${view.ai.capUsd.toFixed(2)}, ${view.ai.callsToday || 0} calls. Billed through Forge LLM; no prompt or report text is logged.`}
        </Text>
      </Stack>

      <MeasuredResults />

      {acc ? <AccuracyRun acc={acc} busy={busy === 'acc'} onStart={() => act('acc', () => call('startAccuracy'))} onRefresh={() => act('accr', load)} /> : null}

      <Stack space="space.100">
        <Inline space="space.050" alignBlock="center">
          <Heading size="small" as="h3">Personal data report</Heading>
          <Info topic="the personal data report">{INFO.privacy}</Info>
        </Inline>
        <Text>
          {pd
            ? `Last run ${when(pd.at)}: ${count(pd.reported, 'account ID', 'account IDs')} reported to Atlassian, ${count(pd.closed, 'closed account', 'closed accounts')} removed. It looked at ${count(pd.recordsScanned, 'stored record', 'stored records')} and ${count(pd.issuesScanned, 'tracked bug', 'tracked bugs')}.`
            : 'Not run yet. It runs once a week.'}
        </Text>
        {pd?.errors?.length ? (
          <SectionMessage appearance="warning" title="The last report did not finish cleanly">
            <Stack space="space.050">{pd.errors.map((e) => <Text key={e}>{e}</Text>)}</Stack>
          </SectionMessage>
        ) : null}
        <Inline>
          <LoadingButton isLoading={busy === 'privacy' || Boolean(privacyStarted)} isDisabled={!view.privacy?.canRun} onClick={() => act('privacy', async () => { const before = String(pd?.at || ''); await call('privacyNow'); setPrivacyStarted({ before }); })}>Run the report now</LoadingButton>
        </Inline>
        {privacyStarted ? <Text size="small" color="color.text.subtle">Started. It runs in the background; the result appears here in under a minute.</Text> : null}
        {!view.privacy?.canRun ? <Text size="small" color="color.text.subtle">The report covers the whole site, so only a Jira admin can start it by hand.</Text> : null}
      </Stack>

      <Stack space="space.100">
        <Inline space="space.050" alignBlock="center">
          <Heading size="small" as="h3">Audit log</Heading>
          <Info topic="the audit log">{INFO.audit}</Info>
        </Inline>
        <DynamicTable
          rowsPerPage={20}
          emptyView={<Text>Nothing recorded yet.</Text>}
          head={{ cells: [{ key: 'at', content: 'When (UTC)' }, { key: 'what', content: 'What' }, { key: 'issue', content: 'Issue' }] }}
          rows={view.audit.map((a, i) => ({
            key: `${a.at}-${i}`,
            cells: [
              { key: 'at', content: when(a.at) },
              { key: 'what', content: a.what },
              { key: 'issue', content: a.issueKey || '' },
            ],
          }))}
        />
      </Stack>
    </Stack>
  );
};

/** The measured run: the shipped prompt on the 83 day-1 reports, scored against the frozen answers. */
const AccuracyRun = ({ acc, busy, onStart, onRefresh }) => {
  const r = acc.run;
  const running = r?.state === 'running';
  const cost = `about $${acc.estimateUsd.toFixed(2)}`;
  return (
    <Stack space="space.100">
      <Inline space="space.050" alignBlock="center">
        <Heading size="small" as="h3">Measure the suggestions again</Heading>
        <Info topic="the measured run">{INFO.accuracyRun}</Info>
      </Inline>
      <Text>
        {`Runs the suggestion prompt this app ships on the ${acc.reports} public bug reports measured on day 1, with ${acc.model}, and scores it against answers frozen before any model saw a report. One run costs ${cost} of Forge LLM, inside the $${acc.capUsd.toFixed(2)} daily limit.`}
      </Text>
      {running ? (
        <Stack space="space.050">
          <ProgressBar value={r.total ? r.done / r.total : 0} ariaLabel="Reports measured so far" />
          <Text size="small" color="color.text.subtle">{`${r.done} of ${r.total} reports so far, $${r.costUsd.toFixed(4)} spent.`}</Text>
        </Stack>
      ) : null}
      {r && r.score && !running ? (
        <SectionMessage appearance={r.state === 'done' ? 'success' : 'warning'} title={r.state === 'done' ? `Last run ${when(r.finishedAt)}` : `Last run stopped ${when(r.finishedAt)}`}>
          <Stack space="space.050">
            <Text>{`Right first pick ${r.score.top1} of ${r.score.scored} (${r.score.top1Pct}%). Right in the top 3: ${r.score.top3} of ${r.score.scored} (${r.score.top3Pct}%). Right level on the first pick: ${r.score.level1Pct}%. No usable answer: ${r.score.empty}.`}</Text>
            <Text size="small" color="color.text.subtle">{`Cost $${r.costUsd.toFixed(4)}. ${r.stoppedReason || ''}`}</Text>
          </Stack>
        </SectionMessage>
      ) : null}
      {!r ? <Text size="small" color="color.text.subtle">Not run in this app yet. The figures above are from day 1.</Text> : null}
      <Inline space="space.100">
        <LoadingButton isLoading={busy} isDisabled={running || !acc.aiEnabled} onClick={onStart}>{`Run it (${cost})`}</LoadingButton>
        {running ? <LoadingButton appearance="subtle" onClick={onRefresh}>Refresh</LoadingButton> : null}
      </Inline>
      {!acc.aiEnabled ? <Text size="small" color="color.text.subtle">Turn AI suggestions on above to run it.</Text> : null}
    </Stack>
  );
};

/** Day-1 measured results for the AI suggestions (83 public bug reports), shown above the rerun button. */
const MeasuredResults = () => (
  <Stack space="space.100">
    <Inline space="space.050" alignBlock="center">
      <Heading size="small" as="h3">How well the AI suggestions work: 83 real public bug reports, criterion names removed</Heading>
      <Info topic="how this was measured">{INFO.measured}</Info>
    </Inline>
    <DynamicTable
      head={{ cells: [{ key: 'm', content: 'Model (Forge LLM)' }, { key: 't1', content: 'Right first pick' }, { key: 't3', content: 'Right in top 3 (95% interval)' }, { key: 'lv', content: 'Right level, first pick' }] }}
      rows={[
        { key: 'haiku', cells: [{ key: 'm', content: 'Claude Haiku 5.5 (default)' }, { key: 't1', content: '72.3%, 60 of 83' }, { key: 't3', content: '81.9%, 68 of 83 (72% to 89%)' }, { key: 'lv', content: '92.8%' }] },
        { key: 'sonnet', cells: [{ key: 'm', content: 'Claude Sonnet 5.5' }, { key: 't1', content: '75.9%, 63 of 83' }, { key: 't3', content: '83.1%, 69 of 83 (74% to 90%)' }, { key: 'lv', content: '94.0%' }] },
      ]}
    />
    <Text size="small" color="color.text.subtle">
      Measured on 8 Dec 2026 with the prompt this app ships. The date depends only on the level and the journey, and the first pick's level was right
      about 93% of the time. AI is off until a Jira admin turns it on, spending is capped at $1.00 a day for the site, and a project admin can
      run the measurement again below.
    </Text>
  </Stack>
);
