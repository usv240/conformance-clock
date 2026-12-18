/*
 * Import tab: bring your own data, or try the demo preset.
 *   - Paste a CSV from an external audit; preview shows every row and its problems; apply creates bugs.
 *   - The preset (a constructed sample audit) can be viewed, pasted in one click, or downloaded.
 *   - "Load sample bugs" fills a sample project with 12 constructed bugs.
 */
import React, { useState } from 'react';
import { Stack, Inline, Text, Heading, Label, TextArea, LoadingButton, Button, DynamicTable, SectionMessage, Link, Lozenge, CodeBlock } from '@forge/react';
import { call, Info, ErrorNote, fmtDate } from '../shared.jsx';
import { INFO } from '../copy.js';

export const ImportTab = ({ urls, onChanged }) => {
  const [csv, setCsv] = useState('');
  // Uncontrolled TextArea (controlled ones drop keystrokes in UI Kit); a new key loads new text.
  const [csvKey, setCsvKey] = useState(0);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [preset, setPreset] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState('');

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
  const loadPreset = async () => {
    const text = preset || (await call('presetCsv'));
    setPreset(text);
    return text;
  };
  const valid = preview ? preview.rows.filter((r) => r.summary && r.summary.length <= 250) : [];

  return (
    <Stack space="space.300">
      <ErrorNote error={error} onDismiss={() => setError(null)} />

      <Stack space="space.100">
        <Inline space="space.050" alignBlock="center">
          <Heading size="small" as="h3">Import an audit (CSV)</Heading>
          <Info topic="importing an audit">{INFO.import}</Info>
        </Inline>
        <Text size="small" color="color.text.subtle">Columns: summary (required), description, criterion, page_or_component, journey, found_on (the day the audit found it, as 2026-11-28). Up to 100 rows per import.</Text>
        <Label labelFor="imp-csv">CSV text</Label>
        <TextArea key={csvKey} id="imp-csv" isMonospaced minimumRows={6} defaultValue={csv} onChange={(e) => { setCsv(e.target.value); setPreview(null); setResult(null); }} placeholder={'summary,description,criterion,page_or_component,journey,found_on\n"Postcode field has no label","Placeholder only",3.3.2,"Checkout",checkout,2026-11-28'} />
        <Inline space="space.100" shouldWrap>
          <LoadingButton isDisabled={!csv.trim()} isLoading={busy === 'preview'} onClick={() => act('preview', async () => setPreview(await call('previewImport', { csv })))}>
            Preview
          </LoadingButton>
          <LoadingButton
            appearance="primary"
            isDisabled={!valid.length}
            isLoading={busy === 'apply'}
            onClick={() => act('apply', async () => { setResult(await call('applyImport', { csv })); setPreview(null); onChanged(); })}
          >
            {valid.length ? `Create ${valid.length} bugs` : 'Create bugs'}
          </LoadingButton>
          <Button appearance="subtle" onClick={() => act('paste', async () => { setCsv(await loadPreset()); setCsvKey(csvKey + 1); setPreview(null); })}>
            Use the sample audit
          </Button>
        </Inline>
      </Stack>

      {preview ? (
        <Stack space="space.100">
          {preview.errors.length ? (
            <SectionMessage appearance="warning" title="About this file">
              <Stack space="space.050">{preview.errors.map((e) => <Text key={e}>{e}</Text>)}</Stack>
            </SectionMessage>
          ) : null}
          <DynamicTable
            caption={`${preview.rows.length} rows read, ${valid.length} will be created`}
            rowsPerPage={20}
            head={{ cells: [{ key: 'l', content: 'Line' }, { key: 's', content: 'Summary' }, { key: 'c', content: 'Criterion' }, { key: 'j', content: 'Journey' }, { key: 'f', content: 'Found on' }, { key: 'p', content: 'Notes' }] }}
            rows={preview.rows.map((r) => ({
              key: String(r.line),
              cells: [
                { key: 'l', content: String(r.line) },
                { key: 's', content: r.summary || '(empty)' },
                { key: 'c', content: r.criterion || '' },
                { key: 'j', content: r.journey || 'other' },
                { key: 'f', content: r.foundOn ? fmtDate(r.foundOn) : '' },
                { key: 'p', content: r.problems.length ? <Lozenge appearance="moved">{r.problems.join(' ')}</Lozenge> : '' },
              ],
            }))}
          />
        </Stack>
      ) : null}

      {result ? (
        <SectionMessage appearance="success" title={`Created ${result.created.length} bugs`}>
          <Text>{`${result.created.join(', ')}. Each needs a person to confirm its criterion in the issue panel before it gets a date.`}</Text>
        </SectionMessage>
      ) : null}

      <Stack space="space.100">
        <Heading size="small" as="h3">Demo data</Heading>
        <Text>The sample audit is constructed data for a made-up shop, Larkspur Outfitters. View it here, paste it above, or download it.</Text>
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Button appearance="subtle" onClick={() => act('view', async () => { await loadPreset(); })}>View the sample audit</Button>
          {urls?.statement ? <Link href={`${urls.statement}?preset=larkspur`} openNewTab>Download larkspur-sample-audit.csv</Link> : null}
        </Inline>
        {preset ? <CodeBlock language="text" text={preset} shouldWrapLongLines /> : null}
        <Inline space="space.050" alignBlock="center">
          <LoadingButton isLoading={busy === 'seed'} onClick={() => act('seed', async () => { const r = await call('seedSample'); setResult({ created: r.created }); onChanged(); })}>
            Load 12 sample bugs
          </LoadingButton>
          <Info topic="sample bugs">{INFO.sample}</Info>
        </Inline>
      </Stack>
    </Stack>
  );
};
