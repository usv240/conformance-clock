/*
 * Issue panel: assess one accessibility bug.
 *
 * States (from the issue property `clock`):
 *   outside scope   -> a note with the scope JQL, nothing else
 *   new / suggested -> pick a criterion (AI suggestions optional), pick the journey, confirm
 *   confirmed       -> the criterion, the fix-by date and why, extend or reopen
 *   not-a-failure   -> the reason, reopen
 *
 * The person decides the criterion. Code decides the date. Nothing here touches priority.
 */
import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, Stack, Inline, Text, Heading, Button, LoadingButton, Select, Label, Textfield, TextArea,
  SectionMessage, Lozenge, Link, Strong, Em, xcss,
} from '@forge/react';
import { call, Info, fmtDate, DueLozenge, StateLozenge, LevelLozenge, ErrorNote, Loading, journeyName } from './shared.jsx';
import { INFO } from './copy.js';

/** Reasons saved before 18 Dec say "policy v0" and carry ISO dates; show them as people read them. */
const readableReason = (text) =>
  String(text || '').replace(/policy v0\b/, 'default policy').replace(/\b(\d{4}-\d{2}-\d{2})\b/g, (d) => fmtDate(d));

const card = xcss({
  padding: 'space.150',
  borderRadius: 'border.radius.200',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderColor: 'color.border',
});

/** Fix-by preview: the clock start the server worked out (state.clockStart) plus the policy's days. */
const START_TEXT = { found: 'the day the audit found it', raised: 'the day it was raised', confirmed: 'today, the day it is confirmed' };

const previewFixBy = (state, level, journeyKey) => {
  const j = state.policy.journeys.find((x) => x.key === journeyKey);
  const tier = j ? j.tier : 'other';
  const days = state.policy.days?.[tier]?.[level];
  if (days === null || days === undefined) return { days: null, date: null, tier };
  const [y, m, day] = state.clockStart.date.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1, day + days));
  return { days, date: d.toISOString().slice(0, 10), tier, from: state.clockStart };
};

const Suggestion = ({ s, onUse, busy, canEdit }) => (
  <Box xcss={card}>
    <Stack space="space.075">
      <Inline spread="space-between" alignBlock="center" shouldWrap>
        <Inline space="space.100" alignBlock="center">
          <Strong>{`${s.sc} ${s.name}`}</Strong>
          <LevelLozenge level={s.level} />
          {s.obsolete ? <Lozenge appearance="removed">Obsolete in 2.2</Lozenge> : null}
        </Inline>
        {canEdit && !s.obsolete ? (
          <Button appearance="default" spacing="compact" isDisabled={busy} onClick={() => onUse(s.sc)}>
            Use this
          </Button>
        ) : null}
      </Inline>
      {s.why ? <Text color="color.text.subtle"><Em>{`"${s.why}"`}</Em></Text> : null}
    </Stack>
  </Box>
);

const SecondOpinion = ({ result }) => (
  <Stack space="space.100">
    {[result.a, result.b].map((side) => (
      <Box key={side.sc} xcss={card}>
        <Stack space="space.050">
          <Inline space="space.100" alignBlock="center">
            <Strong>{`For ${side.sc}`}</Strong>
            {/* A badge only when the model named a strength; a missing side gets none. */}
            {side.strength ? <Lozenge appearance={side.strength === 'strong' ? 'success' : 'default'}>{`${side.strength} case`}</Lozenge> : null}
          </Inline>
          {side.missing || !side.argument
            ? <Text color="color.text.subtle">This side did not come back in full. Ask for the second opinion again to retry.</Text>
            : <Text>{side.argument}</Text>}
        </Stack>
      </Box>
    ))}
    {result.summary ? (
      <SectionMessage appearance="discovery" title="Neutral summary">
        <Text>{result.summary}</Text>
      </SectionMessage>
    ) : null}
    {/* The server marks an opinion incomplete when a side or the summary did not come back. */}
    {result.complete === false ? (
      <Text size="small" color="color.text.subtle">Part of this opinion did not come back, so it was not kept. Asking again makes a fresh attempt within the daily AI budget.</Text>
    ) : null}
    <Text size="small" color="color.text.subtlest">
      {result.cached ? 'Shown from earlier today, no new cost.' : `AI cost for this opinion: $${(result.costUsd || 0).toFixed(4)}.`}
    </Text>
  </Stack>
);

const Assess = ({ state, criteria, reload }) => {
  const suggestions = state.clock?.suggestions || [];
  const [criterion, setCriterion] = useState(null);
  const [journey, setJourney] = useState(state.journey.key);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState(null);
  const [opinion, setOpinion] = useState(null);
  const [notFailure, setNotFailure] = useState(false);
  const [reason, setReason] = useState('');

  const run = async (what, fn) => {
    setBusy(what);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e);
    } finally {
      setBusy('');
    }
  };

  const options = criteria.map((c) => ({
    label: `${c.sc} ${c.name} (Level ${c.level})${c.obsolete ? ', obsolete in WCAG 2.2' : ''}`,
    value: c.sc,
  }));
  const journeyOptions = [
    ...state.policy.journeys.map((j) => ({ label: `${j.name} (${j.tier})`, value: j.key })),
    { label: 'Other', value: 'other' },
  ];
  const picked = criteria.find((c) => c.sc === criterion);
  const preview = picked ? previewFixBy(state, picked.level, journey) : null;

  const confirm = (sc) => run('confirm', async () => {
    await call('confirm', { criterion: sc, journey });
    await reload();
  });

  return (
    <Stack space="space.200">
      <ErrorNote error={error} onDismiss={() => setError(null)} />

      <Stack space="space.100">
        <Inline space="space.050" alignBlock="center">
          <Heading size="xsmall" as="h3">Which WCAG criterion does this bug fail?</Heading>
          <Info topic="the criterion">{INFO.criterion}</Info>
        </Inline>

        {suggestions.length ? (
          <Stack space="space.100">
            <Inline space="space.050" alignBlock="center">
              <Text size="small" color="color.text.subtle">AI suggestions, most likely first</Text>
              <Info topic="AI suggestions">{INFO.suggestions}</Info>
            </Inline>
            {suggestions.map((s) => (
              <Suggestion key={s.sc} s={s} busy={Boolean(busy)} canEdit={state.canEdit} onUse={(sc) => setCriterion(sc)} />
            ))}
          </Stack>
        ) : null}

        <Inline space="space.100" alignBlock="center" shouldWrap>
          {state.ai.enabled ? (
            <LoadingButton isLoading={busy === 'suggest'} isDisabled={Boolean(busy) && busy !== 'suggest'} onClick={() => run('suggest', async () => { await call('suggest'); await reload(); })}>
              {suggestions.length ? 'Suggest again' : 'Suggest criteria'}
            </LoadingButton>
          ) : (
            <Text size="small" color="color.text.subtle">AI suggestions are off for this site. Pick the criterion below.</Text>
          )}
          {state.ai.enabled && suggestions.length >= 2 ? (
            <Inline space="space.050" alignBlock="center">
              <LoadingButton appearance="subtle" isLoading={busy === 'opinion'} isDisabled={Boolean(busy) && busy !== 'opinion'} onClick={() => run('opinion', async () => setOpinion(await call('secondOpinion')))}>
                {`Second opinion: ${suggestions[0].sc} or ${suggestions[1].sc}?`}
              </LoadingButton>
              <Info topic="the second opinion">{INFO.secondOpinion}</Info>
            </Inline>
          ) : null}
        </Inline>
        {opinion ? <SecondOpinion result={opinion} /> : null}
      </Stack>

      {state.canEdit ? (
        <Stack space="space.150">
          <Stack space="space.050">
            <Label labelFor="clock-criterion">Criterion</Label>
            <Select
              inputId="clock-criterion"
              isSearchable
              placeholder="Search by number or name, for example 1.4.3 or contrast"
              options={options}
              value={options.find((o) => o.value === criterion) || null}
              onChange={(o) => setCriterion(o ? o.value : null)}
            />
          </Stack>
          {picked?.obsolete ? (
            <SectionMessage appearance="warning" title={`${picked.sc} is obsolete in WCAG 2.2`}>
              <Text>Choose 4.1.2 Name, Role, Value for missing names or roles, or 1.3.1 Info and Relationships for structure.</Text>
            </SectionMessage>
          ) : null}
          {picked && !picked.obsolete ? <Text size="small" color="color.text.subtle">{picked.text}</Text> : null}

          <Stack space="space.050">
            <Inline space="space.050" alignBlock="center">
              <Label labelFor="clock-journey">Journey</Label>
              <Info topic="journeys">{INFO.journey}</Info>
            </Inline>
            <Select
              inputId="clock-journey"
              options={journeyOptions}
              value={journeyOptions.find((o) => o.value === journey)}
              onChange={(o) => setJourney(o ? o.value : 'other')}
            />
            <Text size="small" color="color.text.subtlest">{state.journey.key === 'other' ? 'No journey label or component found on this issue.' : `${state.journey.name} comes from the issue's labels or components.`}</Text>
          </Stack>

          {preview ? (
            <Inline space="space.050" alignBlock="center">
              <Text>
                {preview.date
                  ? `Fix by ${fmtDate(preview.date)}: ${preview.days} days for Level ${picked.level} on a ${preview.tier} journey, counted from ${fmtDate(preview.from.date)} (${START_TEXT[preview.from.from]}).`
                  : `No fix-by date: the policy sets none for Level ${picked.level} on a ${preview.tier} journey.`}
              </Text>
              <Info topic="fix-by dates">{INFO.fixBy}</Info>
            </Inline>
          ) : null}

          <Inline space="space.100" shouldWrap>
            <LoadingButton appearance="primary" isLoading={busy === 'confirm'} isDisabled={!picked || picked.obsolete || (Boolean(busy) && busy !== 'confirm')} onClick={() => confirm(criterion)}>
              {picked ? `Confirm ${picked.sc}` : 'Confirm'}
            </LoadingButton>
            <Button appearance="subtle" isDisabled={Boolean(busy)} onClick={() => setNotFailure(!notFailure)}>
              Not a WCAG failure
            </Button>
          </Inline>

          {notFailure ? (
            <Stack space="space.100">
              <Inline space="space.050" alignBlock="center">
                <Label labelFor="clock-not-reason">Why is this not a WCAG failure?</Label>
                <Info topic="not a failure">{INFO.notFailure}</Info>
              </Inline>
              <TextArea id="clock-not-reason" minimumRows={2} defaultValue={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: a usability improvement; the control already has a name." />
              <Inline>
                <LoadingButton isLoading={busy === 'not'} isDisabled={reason.trim().length < 3} onClick={() => run('not', async () => { await call('notFailure', { reason }); await reload(); })}>
                  Save
                </LoadingButton>
              </Inline>
            </Stack>
          ) : null}
        </Stack>
      ) : (
        <Text color="color.text.subtle">You can see this assessment. Confirming it needs permission to edit the issue.</Text>
      )}
    </Stack>
  );
};

const Confirmed = ({ state, criteria, reload }) => {
  const c = state.clock;
  const sc = criteria.find((x) => x.sc === c.criterion);
  const [extending, setExtending] = useState(false);
  const [days, setDays] = useState('14');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState(null);

  const run = async (what, fn) => {
    setBusy(what);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e);
    } finally {
      setBusy('');
    }
  };

  return (
    <Stack space="space.200">
      <ErrorNote error={error} onDismiss={() => setError(null)} />
      <Stack space="space.050">
        <Inline space="space.050" alignBlock="center">
          <Heading size="xsmall" as="h3">{`${c.criterion} ${sc ? sc.name : ''}`}</Heading>
          <Info topic="the criterion">{INFO.criterion}</Info>
        </Inline>
        {sc ? <Text size="small" color="color.text.subtle">{sc.text}</Text> : null}
        {sc ? <Link href={sc.url} openNewTab>Understanding this criterion (W3C)</Link> : null}
      </Stack>

      <Stack space="space.050">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Text>{c.fixBy ? <Strong>{`Fix by ${fmtDate(c.fixBy)}`}</Strong> : 'No fix-by date'}</Text>
          <DueLozenge fixBy={c.fixBy} today={state.today} />
          {c.extension ? <Lozenge appearance="moved">Extended</Lozenge> : null}
          <Info topic="fix-by dates">{INFO.fixBy}</Info>
        </Inline>
        <Text size="small" color="color.text.subtle">{readableReason(c.fixByReason)}</Text>
        <Text size="small" color="color.text.subtle">{`Journey: ${journeyName(state.policy.journeys, c.journey)} (${c.tier}). ${c.policyVersion ? `Policy version ${c.policyVersion}` : 'Default policy'}.`}</Text>
      </Stack>

      <Inline space="space.050" alignBlock="center">
        <Text size="small">
          {state.statementRow
            ? state.statementRow.signed
              ? 'Statement row: signed.'
              : 'Statement row: waiting for a sign-off on the project page.'
            : state.issue.resolution
              ? `Resolved as ${state.issue.resolution}.`
              : 'Statement row: added the next time the statement is opened.'}
        </Text>
        <Info topic="statement rows">{INFO.statementRow}</Info>
      </Inline>

      {state.canEdit ? (
        <Inline space="space.100" shouldWrap>
          <Button isDisabled={Boolean(busy)} onClick={() => setExtending(!extending)}>Extend date</Button>
          <LoadingButton appearance="subtle" isLoading={busy === 'reopen'} isDisabled={Boolean(busy)} onClick={() => run('reopen', async () => { await call('reopen'); await reload(); })}>
            Reopen assessment
          </LoadingButton>
        </Inline>
      ) : null}

      {extending ? (
        <Box xcss={card}>
          <Stack space="space.100">
            <Inline space="space.050" alignBlock="center">
              <Strong>Extend the fix-by date</Strong>
              <Info topic="extensions">{INFO.extension}</Info>
            </Inline>
            <Stack space="space.050">
              <Label labelFor="clock-ext-days">Days (1 to 90)</Label>
              <Textfield id="clock-ext-days" type="number" min={1} max={90} width={80} defaultValue={days} onChange={(e) => setDays(e.target.value)} />
            </Stack>
            <Stack space="space.050">
              <Label labelFor="clock-ext-reason">Reason (kept in the audit log)</Label>
              <TextArea id="clock-ext-reason" minimumRows={2} defaultValue={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: waiting on the design system release on 12 Jan." />
            </Stack>
            <Inline>
              <LoadingButton appearance="primary" isLoading={busy === 'extend'} isDisabled={reason.trim().length < 10} onClick={() => run('extend', async () => { await call('extend', { days: Number(days), reason }); setExtending(false); await reload(); })}>
                Save extension
              </LoadingButton>
            </Inline>
          </Stack>
        </Box>
      ) : null}
    </Stack>
  );
};

const NotFailure = ({ state, reload }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  return (
    <Stack space="space.150">
      <ErrorNote error={error} />
      <Text>{state.clock.reason ? `Reason: ${state.clock.reason}` : 'No reason was given.'}</Text>
      {state.canEdit ? (
        <Inline>
          <LoadingButton isLoading={busy} onClick={async () => { setBusy(true); try { await call('reopen'); await reload(); } catch (e) { setError(e); } setBusy(false); }}>
            Reopen assessment
          </LoadingButton>
        </Inline>
      ) : null}
    </Stack>
  );
};

const App = () => {
  const [state, setState] = useState(null);
  const [criteria, setCriteria] = useState([]);
  const [error, setError] = useState(null);

  const reload = async () => {
    try {
      setState(await call('panel'));
      setError(null);
    } catch (e) {
      setError(e);
    }
  };

  useEffect(() => {
    reload();
    call('criteria').then(setCriteria).catch(setError);
  }, []);

  if (error && !state) return <ErrorNote error={error} />;
  if (!state || !criteria.length) return <Loading label="Loading the clock" />;

  if (!state.inScope) {
    return (
      <SectionMessage appearance="information" title="Not on the clock">
        <Text>{`This issue does not match the project's accessibility scope: ${state.scopeJql}. Add the accessibility label to put it on the clock.`}</Text>
      </SectionMessage>
    );
  }

  const st = state.clock?.state || 'new';
  return (
    <Stack space="space.200">
      <Inline spread="space-between" alignBlock="center">
        <Inline space="space.100" alignBlock="center">
          <StateLozenge state={st} fixed={state.issue.fixed} />
          {st === 'confirmed' ? <LevelLozenge level={state.clock.level} /> : null}
        </Inline>
        <Info topic="Conformance Clock">{INFO.priority}</Info>
      </Inline>
      {st === 'confirmed' ? <Confirmed state={state} criteria={criteria} reload={reload} /> : null}
      {st === 'not-a-failure' ? <NotFailure state={state} reload={reload} /> : null}
      {st === 'new' || st === 'suggested' ? <Assess state={state} criteria={criteria} reload={reload} /> : null}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
