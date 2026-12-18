/*
 * Project page: Conformance Clock for one Jira project.
 * Tabs: Overview, Clock, Statement, Policy, Import, Developer API, Health.
 *
 * The clock view and the public URLs load once here and are shared with the tabs.
 * Tabs unmount when hidden, so each tab loads its own data fresh when it is opened.
 */
import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Stack, Tabs, TabList, Tab, TabPanel, Box, useProductContext, xcss } from '@forge/react';
import { call, ErrorNote, Loading } from './shared.jsx';
import { Overview } from './tabs/overview.jsx';
import { ClockTab } from './tabs/clock.jsx';
import { StatementTab } from './tabs/statement.jsx';
import { PolicyTab } from './tabs/policy.jsx';
import { ImportTab } from './tabs/importTab.jsx';
import { DeveloperTab } from './tabs/developer.jsx';
import { HealthTab } from './tabs/health.jsx';

const TABS = ['overview', 'clock', 'statement', 'policy', 'import', 'developer', 'health'];
const TAB_NAMES = ['Overview', 'Clock', 'Statement', 'Policy', 'Import', 'Developer API', 'Health'];

// width: the tab panel is a flex item, so without it a tab with only a table shrinks to fit.
const panel = xcss({ paddingBlock: 'space.200', width: '100%' });

const App = () => {
  const context = useProductContext();
  const projectKey = context?.extension?.project?.key;
  const [clock, setClock] = useState(null);
  const [journeys, setJourneys] = useState([]);
  const [urls, setUrls] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState(0);

  const loadClock = async () => {
    try {
      const [c, p] = await Promise.all([call('clock'), call('policy')]);
      setClock(c);
      setJourneys(p.policy.journeys);
      setError(null);
    } catch (e) {
      setError(e);
    }
  };

  useEffect(() => {
    loadClock();
    call('urls').then(setUrls).catch(() => setUrls(null));
  }, []);

  const goTo = (name) => setTab(Math.max(0, TABS.indexOf(name)));

  return (
    <Stack space="space.200">
      {/* Jira already shows the module title "Conformance Clock" above the app, so no heading here. */}
      <ErrorNote error={error} onDismiss={() => setError(null)} />
      <Tabs id="clock-tabs" selected={tab} onChange={(i) => setTab(i)} shouldUnmountTabPanelOnChange>
        <TabList>
          {TAB_NAMES.map((n) => <Tab key={n}>{n}</Tab>)}
        </TabList>
        <TabPanel>
          <Box xcss={panel}>{clock ? <Overview clock={clock} goTo={goTo} /> : <Loading label="Reading Jira" />}</Box>
        </TabPanel>
        <TabPanel>
          <Box xcss={panel}>{clock ? <ClockTab clock={clock} journeys={journeys} reload={loadClock} /> : <Loading label="Reading Jira" />}</Box>
        </TabPanel>
        <TabPanel>
          <Box xcss={panel}><StatementTab projectKey={projectKey} urls={urls} /></Box>
        </TabPanel>
        <TabPanel>
          <Box xcss={panel}><PolicyTab onSaved={loadClock} /></Box>
        </TabPanel>
        <TabPanel>
          <Box xcss={panel}><ImportTab urls={urls} onChanged={loadClock} /></Box>
        </TabPanel>
        <TabPanel>
          <Box xcss={panel}><DeveloperTab urls={urls} journeys={journeys} /></Box>
        </TabPanel>
        <TabPanel>
          <Box xcss={panel}><HealthTab onChanged={loadClock} /></Box>
        </TabPanel>
      </Tabs>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
