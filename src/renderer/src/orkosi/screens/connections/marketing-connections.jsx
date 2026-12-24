/**
 * Connections — every outside account and service of the workspace in one list: see them, connect one, fix one. The
 * sign-in of another service is that service's own page and opens in the person's browser; the rest is here.
 *
 *   GET /api/marketing/social/platforms                                 the networks and how each is connected
 *   GET /api/marketing/social/accounts?product_slug=…
 *   GET /api/marketing/ads/networks?product_slug=…  ·  /accounts?product_slug=…
 *   GET /api/marketing/messaging/channels?product_slug=…
 *   GET /api/connectors?product_slug=…                                  the apps
 *   GET /api/public-content/message-channels  ·  /beta-labels           what the platform has not opened yet
 *   GET /api/marketing/prices  ·  /charges?limit=25
 *   and the routes of each window: _social.jsx, _ads.jsx, _messaging.jsx, _apps.jsx
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { FINDABLE, maySee, pageOf } from '../../nav.js';
import { Badge, Columns, Empty, Failed, Icon, Load, Page, Panel, SearchBox, Skeleton, Table, fmt, useLoad, useTab } from '../../kit.jsx';
import { ELSEWHERE, FAMILIES, MESSAGING, matches, stateOf } from './_model.js';
import { Row } from './_parts.jsx';
import { markIdOf } from './r2-prod-conn-model.js';
import { ConnectionsHead, FamilyStrip } from './r2-prod-connections.jsx';
import { ConnectSocial, SocialAccount } from './_social.jsx';
import { AdAccount, ChooseAccounts, ConnectAds } from './_ads.jsx';
import { ConnectMessaging, MessagingChannel } from './_messaging.jsx';
import { ConnectApp, ConnectedApp } from './_apps.jsx';

/** How many apps the list shows before a person asks for all of them. */
const FIRST_APPS = 6;
const FAMILY_TABS = ['all', ...FAMILIES.map((f) => f.id)];

function Prices() {
  const prices = useLoad(() => api.get('/marketing/prices'), []);
  const charges = useLoad(() => api.get('/marketing/charges', { limit: 25 }), []);
  const paid = (c) => {
    if (c.refunded) return <Badge>Refunded</Badge>;
    if (c.paid_by) return 'Paid by Orkosi';
    return c.waived || !Number(c.amount_cents) ? 'Free' : fmt.money(c.amount_cents);
  };
  return (
    <Columns>
      <Panel title="Latest charges" hint="What marketing work cost, newest first." flush>
        <Load state={charges}>
          {(body) => (
            <Table
              label="Charges"
              rows={listOf(body)}
              empty="Nothing was charged yet."
              cols={[
                {
                  key: 'what',
                  label: 'For',
                  render: (c) => `${c.label || fmt.words(c.feature_key)}${Number(c.quantity) > 1 ? ` × ${c.quantity}` : ''}`,
                },
                { key: 'when', label: 'When', render: (c) => fmt.ago(c.created_at) },
                { key: 'cost', label: 'Cost', align: 'right', render: paid },
              ]}
            />
          )}
        </Load>
      </Panel>
      <Panel title="Prices" hint="Paid from your credits." flush>
        <Load state={prices}>
          {(body) => (
            <Table
              label="Prices"
              rows={listOf(body)}
              keyOf={(p) => p.key}
              cols={[
                { key: 'label', label: 'For' },
                {
                  key: 'usd',
                  label: 'Price',
                  align: 'right',
                  render: (p) => (Number(p.usd) > 0 ? fmt.money(Number(p.usd) * 100) : 'Free'),
                },
              ]}
            />
          )}
        </Load>
      </Panel>
    </Columns>
  );
}

/** Everything the list is made of, each family read on its own: one that is refused does not empty the others. */
function useConnections(slug) {
  const scope = { product_slug: slug };
  const networks = useLoad(() => api.get('/marketing/social/platforms'), [slug]);
  const accounts = useLoad(() => api.get('/marketing/social/accounts', scope), [slug]);
  const adNetworks = useLoad(() => api.get('/marketing/ads/networks', { ...scope, limit: 100 }), [slug]);
  const adAccounts = useLoad(() => api.get('/marketing/ads/accounts', scope), [slug]);
  const channels = useLoad(() => api.get('/marketing/messaging/channels', { ...scope, limit: 100 }), [slug]);
  const apps = useLoad(() => api.get('/connectors', scope), [slug]);
  const switches = useLoad(() => api.get('/public-content/message-channels').then(itemOf), []);
  const marks = useLoad(() => api.get('/public-content/beta-labels').then(itemOf), []);
  return {
    networks,
    accounts,
    adNetworks,
    adAccounts,
    channels,
    apps,
    switches,
    showSoon: marks.data?.marks?.soon === true,
    of: { social: [networks, accounts], ads: [adNetworks, adAccounts], messaging: [channels, switches], apps: [apps] },
  };
}

export default function Connections() {
  const { product, role, go } = useOrkosi();
  const c = useConnections(product.slug);
  const [family, setFamily] = useTab(FAMILY_TABS, 'all');
  const [words, setWords] = useState('');
  const [all, setAll] = useState(false);
  const [opened, setOpened] = useState(null);
  const typed = words.trim();

  // ── the rows of each family ─────────────────────────────────────────────────────────────────────────────────
  // (what the platform has not opened yet is not shown to a customer unless the owner of the platform says so)
  const soonRow = (row, reason) => (c.showSoon ? { ...row, sub: reason || row.sub, state: ['Soon', 'muted'] } : null);
  const networks = listOf(c.networks.data);
  const social = [
    ...listOf(c.accounts.data).map((a) => {
      const network = networks.find((n) => n.id === a.platform);
      return {
        id: `social:${a.id}`,
        title: a.display_name || a.handle || network?.label || fmt.words(a.platform),
        sub: [network?.label || fmt.words(a.platform), a.handle, a.last_error].filter(Boolean).join(' · '),
        icon: 'share-2',
        mark: markIdOf({ platform: a.platform }),
        picture: a.avatar_url,
        state: stateOf(a.status),
        button: 'Manage',
        onPress: () => setOpened({ what: 'social-account', account: a, network }),
      };
    }),
    ...networks.map((n) => {
      const row = {
        id: `network:${n.id}`,
        title: n.label,
        sub: 'Posting and numbers',
        icon: 'share-2',
        mark: markIdOf({ platform: n.id }),
      };
      if (n.configured === false || n.awaiting_review) return soonRow(row, n.soon_reason);
      const has = listOf(c.accounts.data).some((a) => a.platform === n.id);
      return { ...row, button: has ? 'Connect another' : 'Connect', onPress: () => setOpened({ what: 'social', network: n }) };
    }),
  ];

  const meta = c.adNetworks.data?.meta || {};
  const adNetworks = c.adNetworks.data
    ? [
        {
          id: 'meta',
          label: 'Meta Ads',
          connect: 'oauth',
          soon: meta.meta_ads_soon,
          soon_reason: meta.meta_ads_soon_reason,
          connect_notice: meta.meta_ads?.connect_notice,
          awaiting_choice: meta.meta_ads?.awaiting_choice,
        },
        ...listOf(c.adNetworks.data),
      ]
    : [];
  const adAccounts = listOf(c.adAccounts.data);
  const activeOf = (id) => adAccounts.filter((a) => a.provider === id && a.source !== 'platform' && a.status === 'active').length;
  const ads = [
    ...adAccounts.map((a) => {
      const network = adNetworks.find((n) => n.id === a.provider);
      return {
        id: `ads:${a.id}`,
        title: a.name || a.external_id,
        sub: [network?.label || fmt.words(a.provider), a.source === 'platform' ? 'Run by Orkosi' : a.external_id, a.currency]
          .filter(Boolean)
          .join(' · '),
        icon: 'megaphone',
        mark: markIdOf({ provider: a.provider }),
        state: a.read_failed ? ['Could not be read', 'muted'] : stateOf(a.status),
        button: 'Manage',
        onPress: () => setOpened({ what: 'ad-account', account: a, network }),
      };
    }),
    ...adNetworks.map((n) => {
      const row = {
        id: `ad-network:${n.id}`,
        title: n.label,
        sub: 'Campaigns and their numbers',
        icon: 'megaphone',
        mark: markIdOf({ provider: n.id }),
      };
      if (n.soon || n.configured === false || n.available === false) return soonRow(row, n.soon_reason);
      if (Number(n.awaiting_choice) > 0)
        return {
          ...row,
          sub: 'You signed in. Choose the accounts to use.',
          state: ['Finish setup', 'warn'],
          button: 'Choose accounts',
          onPress: () => setOpened({ what: 'choose', network: n }),
        };
      return {
        ...row,
        button: adAccounts.some((a) => a.provider === n.id && a.source !== 'platform') ? 'Connect another' : 'Connect',
        onPress: () => setOpened({ what: 'ads', network: n }),
      };
    }),
  ];

  const messaging = [
    ...listOf(c.channels.data)
      .filter((m) => m.status !== 'disconnected')
      .map((m) => ({
        id: `channel:${m.id}`,
        title: m.display_name || m.health?.verified_name || m.address || MESSAGING[m.kind]?.label,
        sub: [MESSAGING[m.kind]?.label || fmt.words(m.kind), m.address, m.last_error].filter(Boolean).join(' · '),
        icon: 'message-circle',
        mark: markIdOf({ kind: m.kind }),
        state: stateOf(m.status, { receiving: m.health?.receiving === true }),
        button: 'Manage',
        onPress: () => setOpened({ what: 'channel', channel: m }),
      })),
    ...Object.entries(MESSAGING).map(([kind, about]) => {
      const row = { id: `messaging:${kind}`, title: about.label, sub: about.about, icon: 'message-circle', mark: markIdOf({ kind }) };
      const gate = c.switches.data?.[kind];
      if (gate?.state === 'soon') return soonRow(row, gate.reason);
      return { ...row, button: 'Connect', onPress: () => setOpened({ what: 'messaging', kind }) };
    }),
  ];

  const known = listOf(c.apps.data, 'connectors').filter((a) => !a.test);
  const appRows = known
    .map((a) => {
      const row = {
        id: `app:${a.slug}`,
        title: a.name,
        sub: a.line,
        icon: 'puzzle',
        mark: markIdOf({ slug: a.slug }),
        picture: a.logo,
        words: (a.categories || []).join(' '),
        on: a.connected,
      };
      if (a.connected || a.state === 'expired' || a.state === 'saved_unverified')
        return {
          ...row,
          on: true,
          sub: a.account_name || a.line,
          state: stateOf(a.state),
          button: 'Manage',
          onPress: () => setOpened({ what: 'app', app: a }),
        };
      if (a.state === 'coming_soon') return soonRow(row, a.soon_reason);
      return { ...row, button: 'Connect', onPress: () => setOpened({ what: 'connect-app', app: a }) };
    })
    .filter(Boolean)
    .sort((a, b) => Number(Boolean(b.on)) - Number(Boolean(a.on)));
  const connectedApps = appRows.filter((r) => r.on).length;
  const apps = all || typed || family === 'apps' ? appRows : appRows.slice(0, connectedApps + FIRST_APPS);

  // (a door may lead to a page the app shows inside another one: it is found by its website name and still opens)
  const pageOfDoor = (id) => pageOf(id) || FINDABLE.find((p) => p.id === id) || null;
  const elsewhere = ELSEWHERE.filter((r) => pageOfDoor(r.page) && maySee(pageOfDoor(r.page), role)).map((r) => ({
    ...r,
    mark: markIdOf({ title: r.title }),
    button: 'Open',
    onPress: () => go(r.page),
  }));
  const rows = { social, ads, messaging, apps };
  const shown = FAMILIES.filter((f) => family === 'all' || f.id === family).map((f) => ({
    ...f,
    states: c.of[f.id] || [],
    rows: (rows[f.id] || elsewhere.filter((r) => r.family === f.id))
      .filter(Boolean)
      .map((r) => ({ ...r, family: f.id }))
      .filter((r) => !typed || matches(r, typed)),
  }));

  // ── the window in front ─────────────────────────────────────────────────────────────────────────────────────
  const close = () => setOpened(null);
  const done = (states) => () => {
    close();
    for (const s of states) s.reload(true);
  };
  const o = opened;
  const windows = {
    social: () => <ConnectSocial network={o.network} onClose={close} onDone={done([c.accounts])} />,
    'social-account': () => (
      <SocialAccount
        account={o.account}
        network={o.network}
        onClose={close}
        onDone={done([c.accounts])}
        onReconnect={() => (o.network ? setOpened({ what: 'social', network: o.network }) : close())}
      />
    ),
    ads: () => (
      <ConnectAds
        network={o.network}
        count={activeOf(o.network.id)}
        onClose={close}
        onDone={(choose) => {
          done([c.adNetworks, c.adAccounts])();
          if (choose) setOpened({ what: 'choose', network: o.network });
        }}
      />
    ),
    choose: () => <ChooseAccounts network={o.network} onClose={close} onDone={done([c.adNetworks, c.adAccounts])} />,
    'ad-account': () => (
      <AdAccount
        account={o.account}
        network={o.network}
        onClose={close}
        onDone={done([c.adNetworks, c.adAccounts])}
        onReconnect={() => (o.network ? setOpened({ what: 'ads', network: o.network }) : close())}
      />
    ),
    messaging: () => <ConnectMessaging kind={o.kind} onClose={close} onDone={done([c.channels])} />,
    channel: () => <MessagingChannel channel={o.channel} onClose={close} onDone={done([c.channels])} />,
    'connect-app': () => <ConnectApp app={o.app} onClose={close} onDone={done([c.apps])} />,
    app: () => (
      <ConnectedApp
        app={o.app}
        onClose={close}
        onDone={done([c.apps])}
        onReconnect={() => setOpened({ what: 'connect-app', app: o.app })}
      />
    ),
  };

  const nothing = shown.every((f) => !f.rows.length && f.states.every((s) => s.data !== undefined));
  // (the figures and the counts of the strip are of every family, whatever the strip shows)
  const every = FAMILIES.map((f) => ({
    id: f.id,
    rows: (rows[f.id] || elsewhere.filter((r) => r.family === f.id))
      .filter(Boolean)
      .filter((r) => !typed || matches({ ...r, family: f.id }, typed)),
  }));
  const reading = Object.values(c.of).some((states) => states.some((s) => s.loading && s.data === undefined));
  return (
    <Page>
      {o && windows[o.what]()}
      <ConnectionsHead rows={every.flatMap((f) => f.rows)} reading={reading} />
      <div className="cn2-bar">
        <FamilyStrip
          families={FAMILIES}
          value={family}
          onChange={setFamily}
          countOf={(id) => every.find((f) => f.id === id)?.rows.length ?? 0}
        />
        <SearchBox value={words} onChange={setWords} placeholder="Find a service" />
      </div>
      {typed && nothing && (
        <Empty icon="search-x" title="No service has that name">
          An app that is not in the list can still be reached with its key, under Keys of other services.
        </Empty>
      )}
      {shown.map((f) => {
        const error = f.states.find((s) => s.error);
        const reading = f.states.some((s) => s.loading && s.data === undefined);
        if (!f.rows.length && !error && !reading) return null;
        return (
          <Panel key={f.id} title={f.label} flush>
            {error ? (
              <Failed error={error.error} onRetry={error.reload} />
            ) : reading ? (
              <Skeleton rows={3} cols={3} />
            ) : (
              <ul className="ok-rows">
                {f.rows.map((row) => (
                  <Row key={row.id} row={row} />
                ))}
              </ul>
            )}
            {f.id === 'apps' && !typed && apps.length < appRows.length && (
              <div className="cn-more">
                <button type="button" className="btn btn-sm" onClick={() => setAll(true)}>
                  <Icon name="chevron-down" /> Show all {appRows.length} apps
                </button>
              </div>
            )}
          </Panel>
        );
      })}
      {family === 'all' && !typed && <Prices />}
    </Page>
  );
}
