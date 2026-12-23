/**
 * Settings › Agent library — what every agent working on this product shares: the entries it reads first, the log of
 * what each one did, and what an independent grader said of their work.
 *
 *   (the entries: _library-entries.jsx; the log: _library-log.jsx; the reviews: _library-reviews.jsx, _review.jsx)
 */
import { useState } from 'react';
import { useOrkosi } from '../../context.js';
import { Page, Tabs } from '../../kit.jsx';
import { WithApp, useApp } from './_parts.jsx';
import { Entries } from './_library-entries.jsx';
import { Log } from './_library-log.jsx';
import { Reviews } from './_library-reviews.jsx';

const TABS = [
  { id: 'entries', label: 'Library' },
  { id: 'log', label: 'Agent log' },
  { id: 'reviews', label: 'Reviews' },
];

export default function Library() {
  const { params, role } = useOrkosi();
  const app = useApp();
  const [tab, setTab] = useState(TABS.some((t) => t.id === params.tab) ? params.tab : 'entries');
  const Shown = { entries: Entries, log: Log, reviews: Reviews }[tab];
  return (
    <Page>
      <Tabs label="Agent library" items={TABS} value={tab} onChange={setTab} />
      <WithApp app={app} none="The library belongs to a product hosted on Orkosi. It opens once this one is set up.">
        <Shown base={app.base} canEdit={role !== 'viewer'} />
      </WithApp>
    </Page>
  );
}
