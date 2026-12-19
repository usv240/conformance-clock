/*
 * Statement tab: the accessibility statement draft, kept in line with Jira.
 *
 * - One row per open, confirmed failure at the target level. Rows appear and disappear with Jira.
 * - "Fully conformant" is locked while any such failure is open; the lock says which issues.
 * - Every row needs a project admin's sign-off. Editing a signed row clears the signature
 *   (the signature is a hash of the text, criterion and date).
 * - Publishing freezes a numbered version; the public page shows only published versions.
 */
import React, { useEffect, useState } from 'react';
import {
  Stack, Inline, Box, Text, Heading, Strong, Label, Textfield, TextArea, RadioGroup, Button, LoadingButton,
  SectionMessage, Lozenge, Link, DynamicTable, CodeBlock, xcss,
} from '@forge/react';
import { call, Info, fmtDate, ErrorNote, Loading } from '../shared.jsx';
import { INFO } from '../copy.js';

const card = xcss({ padding: 'space.150', borderRadius: 'border.radius.200', borderWidth: 'border.width', borderStyle: 'solid', borderColor: 'color.border' });

const HEADER_FIELDS = [
  ['organisation', 'Organisation', 'Larkspur Outfitters Ltd (sample)'],
  ['scope', 'What the statement covers', 'The Larkspur Outfitters web shop'],
  ['scopeUrl', 'Address of what it covers', 'https://shop.example.com'],
  ['contact', 'How people report a problem', 'accessibility@example.com'],
  ['method', 'How conformance was assessed', 'Self-assessment and an external audit, tracked in Jira'],
  ['enforcement', 'Enforcement procedure (EU public bodies)', 'Optional'],
];

const STATUS_TEXT = { fully: 'Fully conformant', partially: 'Partially conformant', not: 'Not conformant' };

/**
 * Why "Fully conformant" cannot be chosen. Two reasons, each listed with links:
 * open confirmed failures at the target level (the draft rows, built from Jira), and
 * in-scope bugs nobody has assessed yet (any of them could be a failure).
 */
const FullyLock = ({ rows, pending, target }) => (
  <SectionMessage appearance="warning" title="Fully conformant is not available">
    <Stack space="space.200">
      {rows.length ? (
        <Stack space="space.050">
          <Text>
            {`Jira has ${rows.length} confirmed Level ${target === 'A' ? 'A' : `A or ${target}`} ${rows.length === 1 ? 'failure' : 'failures'} still open. The statement can claim full conformance once ${rows.length === 1 ? 'it is' : 'they are'} fixed:`}
          </Text>
          {/* Soonest fix-by date first, so an overdue failure leads the list. The dates are
              ISO strings (YYYY-MM-DD), so a plain string compare sorts them; rows with no
              date go last. A copy is sorted, so the draft rows below keep their own order. */}
          {[...rows].sort((a, b) => (a.fixBy || '9999').localeCompare(b.fixBy || '9999')).map((r) => (
            <Inline key={r.issueKey} space="space.100" alignBlock="center" shouldWrap>
              <Link href={`/browse/${r.issueKey}`}>{r.issueKey}</Link>
              <Text>{`WCAG ${r.criterion}, Level ${r.level}, ${r.fixBy ? `fix by ${fmtDate(r.fixBy)}` : 'no fix-by date'}`}</Text>
            </Inline>
          ))}
        </Stack>
      ) : null}
      {pending.length ? (
        <Stack space="space.050">
          <Text>
            {`${pending.length} ${pending.length === 1 ? 'bug is' : 'bugs are'} on the clock but not assessed yet. Each one could be a failure, so confirm a criterion or mark it "not a WCAG failure":`}
          </Text>
          {/* The first five only, so the warning stays readable; the Clock tab lists them all. */}
          {pending.slice(0, 5).map((p) => (
            <Inline key={p.key} space="space.100" alignBlock="center" shouldWrap>
              <Link href={`/browse/${p.key}`}>{p.key}</Link>
              <Text>{p.summary}</Text>
            </Inline>
          ))}
          {pending.length > 5 ? <Text color="color.text.subtle">{`And ${pending.length - 5} more on the Clock tab (Show: Not assessed).`}</Text> : null}
        </Stack>
      ) : null}
    </Stack>
  </SectionMessage>
);

const Row = ({ row, canPublish, onSaved, setError }) => {
  const [text, setText] = useState(row.text);
  const [busy, setBusy] = useState('');
  const dirty = text.trim() !== row.text;
  const act = async (what, fn) => {
    setBusy(what);
    try {
      await fn();
      await onSaved();
    } catch (e) {
      setError(e);
    } finally {
      setBusy('');
    }
  };
  return (
    <Box xcss={card}>
      <Stack space="space.100">
        <Inline spread="space-between" alignBlock="center" shouldWrap>
          <Inline space="space.100" alignBlock="center">
            <Link href={`/browse/${row.issueKey}`}>{row.issueKey}</Link>
            <Text>{`WCAG ${row.criterion}, Level ${row.level}, ${row.fixBy ? `fix by ${fmtDate(row.fixBy)}` : 'no fix-by date'}`}</Text>
          </Inline>
          {row.signed ? <Lozenge appearance="success">{`Signed by ${row.signedByName || 'an admin'}`}</Lozenge> : <Lozenge appearance="moved">Needs sign-off</Lozenge>}
        </Inline>
        {canPublish ? (
          <Stack space="space.075">
            <Label labelFor={`row-${row.issueKey}`}>Statement wording</Label>
            <TextArea id={`row-${row.issueKey}`} minimumRows={2} defaultValue={text} onChange={(e) => setText(e.target.value)} />
            <Inline space="space.100">
              <LoadingButton isDisabled={!dirty || Boolean(busy)} isLoading={busy === 'save'} onClick={() => act('save', () => call('editRow', { issueKey: row.issueKey, text }))}>
                {row.signed ? 'Save (removes the signature)' : 'Save wording'}
              </LoadingButton>
              <LoadingButton appearance="primary" isDisabled={row.signed || dirty || Boolean(busy)} isLoading={busy === 'sign'} onClick={() => act('sign', () => call('signRow', { issueKey: row.issueKey }))}>
                Sign this row
              </LoadingButton>
            </Inline>
          </Stack>
        ) : (
          <Text>{row.text}</Text>
        )}
      </Stack>
    </Box>
  );
};

export const StatementTab = ({ projectKey, urls }) => {
  const [view, setView] = useState(null);
  const [header, setHeader] = useState(null);
  const [status, setStatus] = useState('partially');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState('');
  const [exported, setExported] = useState(null);
  const [diff, setDiff] = useState(null);

  const load = async () => {
    try {
      const v = await call('statement');
      setView(v);
      setHeader(v.draft.header);
      setStatus(v.draft.status);
    } catch (e) {
      setError(e);
    }
  };
  useEffect(() => { load(); }, []);

  if (!view) return error ? <ErrorNote error={error} /> : <Loading label="Bringing the draft in line with Jira" />;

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

  const publicUrl = urls?.statement ? `${urls.statement}?p=${projectKey}` : null;
  const statusOptions = Object.keys(STATUS_TEXT).map((k) => ({
    name: 'clock-status',
    value: k,
    label: view.options[k].allowed ? STATUS_TEXT[k] : `${STATUS_TEXT[k]} (locked)`,
    isDisabled: !view.options[k].allowed || !view.canPublish,
  }));
  const signedCount = view.draft.rows.filter((r) => r.signed).length;

  return (
    <Stack space="space.300">
      <ErrorNote error={error} onDismiss={() => setError(null)} />

      {view.stale.length ? (
        <SectionMessage appearance="warning" title={`Published version ${view.published.n} no longer matches Jira`}>
          <Stack space="space.050">
            {view.stale.map((s) => <Text key={s.text}>{s.text}</Text>)}
            <Inline space="space.050" alignBlock="center">
              <Text size="small">Publish a new version to bring the public page in line.</Text>
              <Info topic="the daily statement check">{INFO.stale}</Info>
            </Inline>
          </Stack>
        </SectionMessage>
      ) : null}
      {view.sync.added.length || view.sync.removed.length ? (
        <SectionMessage appearance="information" title="The draft was brought in line with Jira">
          <Text>
            {[view.sync.added.length && `Added ${view.sync.added.join(', ')}.`, view.sync.removed.length && `Removed ${view.sync.removed.join(', ')} (fixed or no longer confirmed).`].filter(Boolean).join(' ')}
          </Text>
        </SectionMessage>
      ) : null}

      <Stack space="space.100">
        <Inline space="space.050" alignBlock="center">
          <Heading size="small" as="h3">Conformance status</Heading>
          <Info topic="the fully conformant lock">{INFO.fully}</Info>
        </Inline>
        <RadioGroup name="clock-status" options={statusOptions} value={status} onChange={(e) => setStatus(e.target.value)} />
        {!view.options.fully.allowed ? <FullyLock rows={view.draft.rows} pending={view.pendingIssues || []} target={view.target} /> : null}
      </Stack>

      <Stack space="space.100">
        <Heading size="small" as="h3">Statement details</Heading>
        {HEADER_FIELDS.map(([k, label, ph]) => (
          <Stack key={k} space="space.050">
            <Label labelFor={`hdr-${k}`}>{label}</Label>
            <Textfield id={`hdr-${k}`} defaultValue={header?.[k] || ''} placeholder={ph} isReadOnly={!view.canPublish} onChange={(e) => setHeader({ ...header, [k]: e.target.value })} />
          </Stack>
        ))}
        {view.canPublish ? (
          <Inline>
            <LoadingButton isLoading={busy === 'header'} onClick={() => act('header', async () => { await call('saveHeader', { header, status }); await load(); })}>
              Save details and status
            </LoadingButton>
          </Inline>
        ) : null}
      </Stack>

      <Stack space="space.100">
        <Inline space="space.050" alignBlock="center">
          <Heading size="small" as="h3">{`Known failures: ${view.draft.rows.length} rows, ${signedCount} signed`}</Heading>
          <Info topic="statement rows">{INFO.statementRow}</Info>
        </Inline>
        {view.draft.rows.length === 0 ? <Text color="color.text.subtle">No open, confirmed failures at the target level. Every row is added from Jira.</Text> : null}
        {view.draft.rows.map((r) => (
          <Row key={`${r.issueKey}-${r.signedHash || 'u'}-${r.text}`} row={r} canPublish={view.canPublish} onSaved={load} setError={setError} />
        ))}
      </Stack>

      <Stack space="space.100">
        <Inline space="space.050" alignBlock="center">
          <Heading size="small" as="h3">Publish</Heading>
          <Info topic="publishing">{INFO.publish}</Info>
        </Inline>
        {view.blockers.length ? (
          <SectionMessage appearance="information" title="Before you can publish">
            <Stack space="space.050">{view.blockers.map((b) => <Text key={b}>{b}</Text>)}</Stack>
          </SectionMessage>
        ) : null}
        {view.canPublish ? (
          <Inline>
            <LoadingButton appearance="primary" isDisabled={view.blockers.length > 0} isLoading={busy === 'publish'} onClick={() => act('publish', async () => { await call('publish'); await load(); })}>
              {`Publish version ${(view.published?.n || 0) + 1}`}
            </LoadingButton>
          </Inline>
        ) : (
          <Text color="color.text.subtle">Only a project admin can edit, sign and publish the statement.</Text>
        )}
      </Stack>

      <Stack space="space.100">
        <Heading size="small" as="h3">Published versions</Heading>
        {view.versions.length === 0 ? <Text color="color.text.subtle">Nothing published yet. The public page answers "not found" until you publish.</Text> : null}
        {view.versions.length ? (
          <DynamicTable
            head={{ cells: [{ key: 'n', content: 'Version' }, { key: 'at', content: 'Published' }, { key: 's', content: 'Status' }, { key: 'r', content: 'Rows' }, { key: 'a', content: '' }] }}
            rows={view.versions.map((v) => ({
              key: String(v.n),
              cells: [
                { key: 'n', content: `v${v.n}` },
                { key: 'at', content: fmtDate(v.publishedAt) },
                { key: 's', content: STATUS_TEXT[v.status] || v.status },
                { key: 'r', content: String(v.rows) },
                {
                  key: 'a',
                  content: v.n > 1 ? (
                    <Button appearance="subtle" spacing="compact" onClick={() => act('diff', async () => setDiff({ n: v.n, ...(await call('diff', { n: v.n })) }))}>
                      {`Changes from v${v.n - 1}`}
                    </Button>
                  ) : '',
                },
              ],
            }))}
          />
        ) : null}
        {diff ? (
          <Text>
            {`v${diff.n}: ${diff.added.length} added${diff.added.length ? ` (${diff.added.join(', ')})` : ''}, ${diff.removed.length} removed${diff.removed.length ? ` (${diff.removed.join(', ')})` : ''}, ${diff.changed.length} reworded${diff.statusChanged ? ', status changed' : ''}.`}
          </Text>
        ) : null}
        {view.published ? (
          <Inline space="space.100" alignBlock="center" shouldWrap>
            {publicUrl ? <Link href={publicUrl} openNewTab>Open the public statement page</Link> : null}
            <LoadingButton appearance="subtle" isLoading={busy === 'md'} onClick={() => act('md', async () => setExported(await call('export', { format: 'md' })))}>
              Show as Markdown
            </LoadingButton>
          </Inline>
        ) : null}
        {exported ? <CodeBlock language="markdown" text={exported} shouldWrapLongLines /> : null}
        {publicUrl && view.published ? <Text size="small" color="color.text.subtlest">{`Public address: ${publicUrl}`}</Text> : null}
      </Stack>
    </Stack>
  );
};
