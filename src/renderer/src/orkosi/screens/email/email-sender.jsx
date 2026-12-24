/**
 * E-mail › Sending (the website's Sender page, named for what it holds now): who the workspace's e-mails come from,
 * in two tabs. "Your address" (_sender.jsx): the address and name they carry, the DNS records that prove the address
 * is yours, where answers go, and the footer of every campaign. "Your own provider" (_provider.jsx; the website's
 * Settings › Email provider page, shown here): the person's own e-mail service for everything the workspace sends,
 * for an owner or an admin as on the website. The tab in front is kept in the page's own params (`useTab`), so
 * `go('settings:email-provider')` lands on the provider.
 */
import { useOrkosi } from '../../context.js';
import { Page, Tabs, useTab } from '../../kit.jsx';
import { Provider } from './_provider.jsx';
import { Sender } from './_sender.jsx';
import './r2-send.css';

const TABS = [
  ['sender', 'Your address'],
  ['provider', 'Your own provider'],
];

export default function EmailSender() {
  const { role } = useOrkosi();
  const tabs = role === 'owner' || role === 'admin' || !role ? TABS : TABS.filter(([id]) => id !== 'provider');
  const [tab, setTab] = useTab(tabs, 'sender');
  return (
    <Page>
      <Tabs items={tabs.map(([id, label]) => ({ id, label }))} value={tab} onChange={setTab} label="Part of Sending" />
      {tab === 'provider' ? <Provider /> : <Sender />}
    </Page>
  );
}
