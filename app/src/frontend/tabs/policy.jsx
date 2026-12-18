/*
 * Policy tab: the rules code uses to set dates.
 *   - target level, days per level and journey tier, journeys and their tiers, scope JQL
 *   - AI model and "suggest on create"
 * Saving is two steps: preview shows every fix-by date that will move, then save applies them.
 */
import React, { useEffect, useState } from 'react';
import { Stack, Inline, Text, Heading, Label, Textfield, Select, Toggle, LoadingButton, Button, DynamicTable, SectionMessage, Link } from '@forge/react';
import { call, Info, fmtDate, ErrorNote, Loading } from '../shared.jsx';
import { INFO } from '../copy.js';

const TIERS = ['critical', 'core', 'other'];
const LEVELS = ['A', 'AA'];
const TIER_OPTIONS = TIERS.map((t) => ({ label: t[0].toUpperCase() + t.slice(1), value: t }));
const TARGETS = [{ label: 'Level A', value: 'A' }, { label: 'Level AA', value: 'AA' }];
const CLOCK_STARTS = [
  { label: 'When the bug is raised, or when the audit found it (default)', value: 'raised' },
  { label: 'When a person confirms the criterion', value: 'confirmed' },
];
const MODELS = [
  { label: 'Claude Haiku 5.5 (default, lower cost)', value: 'claude-haiku-5-5' },
  { label: 'Claude Sonnet 5.5', value: 'claude-sonnet-5-5' },
];

export const PolicyTab = ({ onSaved }) => {
  const [policy, setPolicy] = useState(null);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState('');
  const [saved, setSaved] = useState(null);
  const [newJourney, setNewJourney] = useState('');
  // Uncontrolled inputs (controlled ones drop keystrokes in UI Kit); bumping the key clears the field.
  const [journeyKey, setJourneyKey] = useState(0);

  useEffect(() => {
    call('policy').then((r) => setPolicy(r.policy)).catch(setError);
  }, []);
  if (!policy) return error ? <ErrorNote error={error} /> : <Loading label="Loading the policy" />;

  // Any edit makes the previous preview out of date.
  const edit = (next) => {
    setPolicy(next);
    setPreview(null);
    setSaved(null);
  };
  const setDays = (tier, level, value) => {
    const n = value === '' ? null : Number(value);
    edit({ ...policy, days: { ...policy.days, [tier]: { ...policy.days[tier], [level]: Number.isNaN(n) ? null : n } } });
  };
  const setTier = (key, tier) => edit({ ...policy, journeys: policy.journeys.map((j) => (j.key === key ? { ...j, tier } : j)) });
  const removeJourney = (key) => edit({ ...policy, journeys: policy.journeys.filter((j) => j.key !== key) });
  const addJourney = () => {
    const name = newJourney.trim();
    const key = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (!key || policy.journeys.some((j) => j.key === key)) return;
    edit({ ...policy, journeys: [...policy.journeys, { key, name, tier: 'core', components: [], labels: [] }] });
    setNewJourney('');
    setJourneyKey(journeyKey + 1);
  };

  const act = async (what, fn) => {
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
  const { version, savedBy, savedAt, ...editable } = policy;
  const moved = preview ? preview.changes.filter((c) => c.from !== c.to) : [];

  return (
    <Stack space="space.300">
      <ErrorNote error={error} onDismiss={() => setError(null)} />
      <Inline space="space.050" alignBlock="center">
        <Text>{version ? `Saved policy version ${version}${savedAt ? `, ${fmtDate(savedAt)}` : ''}.` : 'Using the default policy. Save it to keep your own days and journeys for this project.'}</Text>
        <Info topic="the policy">{INFO.policy}</Info>
      </Inline>

      <Stack space="space.100">
        <Inline space="space.050" alignBlock="center">
          <Label labelFor="pol-target">Target level</Label>
          <Info topic="the target level">{INFO.target}</Info>
        </Inline>
        <Select inputId="pol-target" options={TARGETS} value={TARGETS.find((t) => t.value === policy.target)} onChange={(o) => edit({ ...policy, target: o.value })} />
      </Stack>

      <Stack space="space.100">
        <Heading size="small" as="h3">Days to fix, by journey tier and WCAG level</Heading>
        <DynamicTable
          head={{ cells: [{ key: 't', content: 'Journey tier' }, ...LEVELS.map((l) => ({ key: l, content: `Level ${l}` }))] }}
          rows={TIERS.map((t) => ({
            key: t,
            cells: [
              { key: 't', content: t[0].toUpperCase() + t.slice(1) },
              ...LEVELS.map((l) => ({
                key: l,
                content: <Textfield aria-labelledby={`days-${t}-${l}`} id={`days-${t}-${l}`} type="number" min={1} max={730} width={90} defaultValue={policy.days[t][l] ?? ''} onChange={(e) => setDays(t, l, e.target.value)} />,
              })),
            ],
          }))}
        />
        <Text size="small" color="color.text.subtle">Level AAA bugs are tracked without a date unless you set a target of AAA in a later version.</Text>
      </Stack>

      <Stack space="space.100">
        <Inline space="space.050" alignBlock="center">
          <Heading size="small" as="h3">Journeys</Heading>
          <Info topic="journeys">{INFO.journey}</Info>
        </Inline>
        <DynamicTable
          head={{ cells: [{ key: 'n', content: 'Journey' }, { key: 'l', content: 'Label that selects it' }, { key: 't', content: 'Tier' }, { key: 'x', content: '' }] }}
          rows={policy.journeys.map((j) => ({
            key: j.key,
            cells: [
              { key: 'n', content: j.name },
              { key: 'l', content: `journey-${j.key}` },
              { key: 't', content: <Select inputId={`tier-${j.key}`} options={TIER_OPTIONS} value={TIER_OPTIONS.find((o) => o.value === j.tier)} onChange={(o) => setTier(j.key, o.value)} /> },
              { key: 'x', content: <Button appearance="subtle" spacing="compact" onClick={() => removeJourney(j.key)}>Remove</Button> },
            ],
          }))}
        />
        <Inline space="space.100" alignBlock="end">
          <Stack space="space.050">
            <Label labelFor="pol-new-journey">Add a journey</Label>
            <Textfield key={journeyKey} id="pol-new-journey" placeholder="For example: Returns" defaultValue="" onChange={(e) => setNewJourney(e.target.value)} />
          </Stack>
          <Button onClick={addJourney} isDisabled={!newJourney.trim()}>Add</Button>
        </Inline>
      </Stack>

      <Stack space="space.100">
        <Inline space="space.050" alignBlock="center">
          <Label labelFor="pol-start">The clock starts</Label>
          <Info topic="when the clock starts">{INFO.clockStart}</Info>
        </Inline>
        <Select
          inputId="pol-start"
          options={CLOCK_STARTS}
          value={CLOCK_STARTS.find((o) => o.value === (policy.clockStartsAt || 'raised'))}
          onChange={(o) => edit({ ...policy, clockStartsAt: o.value })}
        />
        <Text size="small" color="color.text.subtle">Applies to bugs confirmed from now on. Dates already set keep the day they were counted from.</Text>
      </Stack>

      <Stack space="space.100">
        <Inline space="space.050" alignBlock="center">
          <Label labelFor="pol-scope">Scope (JQL)</Label>
          <Info topic="the scope">{INFO.scope}</Info>
        </Inline>
        <Textfield id="pol-scope" isMonospaced defaultValue={policy.scopeJql} onChange={(e) => edit({ ...policy, scopeJql: e.target.value })} />
      </Stack>

      <Stack space="space.100">
        <Inline space="space.050" alignBlock="center">
          <Heading size="small" as="h3">AI suggestions</Heading>
          <Info topic="AI spending">{INFO.aiSpend}</Info>
        </Inline>
        <Stack space="space.050">
          <Label labelFor="pol-model">Model (Forge LLM)</Label>
          <Select inputId="pol-model" options={MODELS} value={MODELS.find((m) => m.value === policy.model)} onChange={(o) => edit({ ...policy, model: o.value })} />
        </Stack>
        <Inline space="space.100" alignBlock="center">
          <Toggle id="pol-oncreate" isChecked={Boolean(policy.suggestOnCreate)} onChange={() => edit({ ...policy, suggestOnCreate: !policy.suggestOnCreate })} />
          <Label labelFor="pol-oncreate">Suggest criteria when an in-scope bug is created (needs AI on, in Health)</Label>
        </Inline>
      </Stack>

      <Stack space="space.100">
        <Inline space="space.100">
          <LoadingButton isLoading={busy === 'preview'} onClick={() => act('preview', async () => setPreview(await call('previewPolicy', { policy: editable })))}>
            Preview date changes
          </LoadingButton>
          <LoadingButton
            appearance="primary"
            isDisabled={!preview || preview.errors.length > 0}
            isLoading={busy === 'save'}
            onClick={() => act('save', async () => {
              const r = await call('savePolicy', { policy: editable });
              setSaved(r);
              setPolicy({ ...policy, version: r.version });
              setPreview(null);
              onSaved();
            })}
          >
            Save policy
          </LoadingButton>
        </Inline>
        {preview && preview.errors.length ? (
          <SectionMessage appearance="error" title="Fix these first">
            <Stack space="space.050">{preview.errors.map((e) => <Text key={e}>{e}</Text>)}</Stack>
          </SectionMessage>
        ) : null}
        {preview && !preview.errors.length ? (
          moved.length ? (
            <DynamicTable
              caption={`${moved.length} fix-by dates will change`}
              head={{ cells: [{ key: 'k', content: 'Issue' }, { key: 'f', content: 'Now' }, { key: 't', content: 'After saving' }] }}
              rows={moved.map((c) => ({ key: c.key, cells: [{ key: 'k', content: <Link href={`/browse/${c.key}`}>{c.key}</Link> }, { key: 'f', content: fmtDate(c.from) || 'none' }, { key: 't', content: fmtDate(c.to) || 'none' }] }))}
            />
          ) : (
            <Text>No fix-by dates change. Saving records a new policy version.</Text>
          )
        ) : null}
        {saved ? <SectionMessage appearance="success" title={`Policy version ${saved.version} saved`}><Text>{saved.queued ? `${saved.changed} fix-by dates change. They are being written in the background and appear on the Clock tab within a few minutes.` : `${saved.changed} confirmed issues were rechecked against it.`}</Text></SectionMessage> : null}
      </Stack>
    </Stack>
  );
};
