/*
 * Developer API tab: keys for the public status API, and a live call.
 * The key is shown once when it is created; only its SHA-256 hash is stored.
 */
import React, { useEffect, useState } from 'react';
import { Stack, Inline, Text, Heading, Label, Textfield, Select, LoadingButton, Button, DynamicTable, SectionMessage, CodeBlock, Lozenge } from '@forge/react';
import { call, Info, fmtDate, ErrorNote, Loading } from '../shared.jsx';
import { INFO } from '../copy.js';

export const DeveloperTab = ({ urls, journeys }) => {
  const [keys, setKeys] = useState(null);
  const [label, setLabel] = useState('');
  // Uncontrolled inputs (controlled ones drop keystrokes in UI Kit); bumping the key clears the field.
  const [labelKey, setLabelKey] = useState(0);
  const [fresh, setFresh] = useState(null);
  const [journey, setJourney] = useState('');
  const [live, setLive] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState('');

  const load = () => call('listKeys').then(setKeys).catch(setError);
  useEffect(() => { load(); }, []);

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

  const journeyOptions = [{ label: 'All journeys', value: '' }, ...journeys.map((j) => ({ label: j.name, value: j.key }))];
  const base = urls?.api || 'https://<your web trigger URL>';
  const example = `curl -s "${base}?path=status${journey ? `&journey=${journey}` : ''}" \\\n  -H "x-clock-key: ${fresh?.key || 'cc_your_key'}"`;

  return (
    <Stack space="space.300">
      <ErrorNote error={error} onDismiss={() => setError(null)} />

      <Stack space="space.100">
        <Inline space="space.050" alignBlock="center">
          <Heading size="small" as="h3">API keys</Heading>
          <Info topic="API keys">{INFO.apiKeys}</Info>
        </Inline>
        <Inline space="space.100" alignBlock="end">
          <Stack space="space.050">
            <Label labelFor="api-label">Key name</Label>
            <Textfield key={labelKey} id="api-label" placeholder="For example: CI release check" defaultValue="" onChange={(e) => setLabel(e.target.value)} />
          </Stack>
          <LoadingButton appearance="primary" isLoading={busy === 'create'} onClick={() => act('create', async () => { setFresh(await call('createKey', { label })); setLabel(''); setLabelKey(labelKey + 1); await load(); })}>
            Create key
          </LoadingButton>
        </Inline>
        {fresh ? (
          <SectionMessage appearance="warning" title="Copy this key now">
            <Stack space="space.050">
              <Text>It is shown once. Only its hash is stored, so it cannot be shown again.</Text>
              <CodeBlock language="text" text={fresh.key} />
            </Stack>
          </SectionMessage>
        ) : null}
        {!keys ? <Loading label="Loading keys" /> : (
          <DynamicTable
            emptyView={<Text>No keys yet.</Text>}
            head={{ cells: [{ key: 'n', content: 'Name' }, { key: 'p', content: 'Starts with' }, { key: 'c', content: 'Created' }, { key: 'u', content: 'Calls' }, { key: 's', content: 'State' }, { key: 'x', content: '' }] }}
            rows={keys.map((k) => ({
              key: k.id,
              cells: [
                { key: 'n', content: k.label },
                { key: 'p', content: `${k.prefix}...` },
                { key: 'c', content: fmtDate(k.createdAt) },
                { key: 'u', content: String(k.count || 0) },
                { key: 's', content: k.revoked ? <Lozenge appearance="removed">Revoked</Lozenge> : <Lozenge appearance="success">Active</Lozenge> },
                { key: 'x', content: k.revoked ? '' : <Button appearance="subtle" spacing="compact" onClick={() => act('revoke', async () => { await call('revokeKey', { id: k.id }); await load(); })}>Revoke</Button> },
              ],
            }))}
          />
        )}
      </Stack>

      <Stack space="space.100">
        <Inline space="space.050" alignBlock="center">
          <Heading size="small" as="h3">Live call</Heading>
          <Info topic="the live call">{INFO.liveCall}</Info>
        </Inline>
        <Stack space="space.050">
          <Label labelFor="api-journey">Journey</Label>
          <Select inputId="api-journey" options={journeyOptions} value={journeyOptions.find((o) => o.value === journey)} onChange={(o) => setJourney(o ? o.value : '')} />
        </Stack>
        <Inline>
          <LoadingButton isLoading={busy === 'live'} onClick={() => act('live', async () => setLive(await call('status', { journey })))}>
            Run the status check
          </LoadingButton>
        </Inline>
        {live ? (
          <Stack space="space.050">
            <Text>
              {live.openConfirmedFailures === 0
                ? `No open confirmed failures for ${live.journey === 'all' ? 'any journey' : live.journey}.`
                : `${live.openConfirmedFailures} open confirmed ${live.openConfirmedFailures === 1 ? 'failure' : 'failures'} for ${live.journey === 'all' ? 'all journeys' : live.journey}, ${live.overdue} overdue.`}
            </Text>
            <CodeBlock language="json" text={JSON.stringify(live, null, 2)} />
          </Stack>
        ) : null}
        <Text size="small" color="color.text.subtle">The same request from a terminal or a CI job:</Text>
        <CodeBlock language="bash" text={example} />
        <Text size="small" color="color.text.subtle">Use path=statement for the latest published statement as JSON. Rovo agents and MCP clients get the same answer from the Conformance status tool.</Text>
      </Stack>
    </Stack>
  );
};
