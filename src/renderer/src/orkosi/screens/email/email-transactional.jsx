/**
 * E-mail › Transactional: the e-mails the product itself sends to one person at a time (a receipt, a sign-in link),
 * in two tabs. "Templates and log" (_transactional.jsx): whether the product can send, its own templates, a test and
 * what was sent lately. "Ready-made kit" (_kit.jsx; the website's Transactional kit page, shown here): the ready-made
 * e-mails the product's app sends by name, each with its words, its preview and the request. The tab in front is kept
 * in the page's own params (`useTab`), so `go('email-kit')` lands on the kit.
 */
import { useState } from 'react';
import { Page, Tabs, useTab } from '../../kit.jsx';
import { Kit } from './_kit.jsx';
import { WithHub } from './_parts.jsx';
import { Transactional } from './_transactional.jsx';
import './r2-send.css';

const TABS = [
  ['log', 'Templates and log'],
  ['kit', 'Ready-made kit'],
];

export default function EmailTransactional() {
  const [tab, setTab] = useTab(TABS, 'log');
  // the ready-made e-mail open in the kit: the page names it and leads back to the list
  const [opened, setOpened] = useState(null);
  const inOne = tab === 'kit' && opened;
  return (
    <Page
      title={inOne ? opened.label : undefined}
      hint={inOne ? opened.description : undefined}
      back={inOne ? { label: 'Ready-made kit', onClick: () => setOpened(null) } : undefined}
    >
      {!inOne && <Tabs items={TABS.map(([id, label]) => ({ id, label }))} value={tab} onChange={setTab} label="Part of Transactional" />}
      <WithHub>
        {(hub) => (tab === 'kit' ? <Kit hub={hub} opened={opened?.key} onOpen={setOpened} /> : <Transactional hub={hub} />)}
      </WithHub>
    </Page>
  );
}
