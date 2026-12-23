/**
 * _seo-sc-card.jsx — the Google Search Console connection of one website, shown whether it is connected or not:
 * the property, the Google account, the last read, Connect or Reconnect (Google's consent page opens in the
 * browser), Sync now, Disconnect, and after a sync the searches Google reported most, each followed with one press.
 *
 *   GET    /api/marketing/seo/sites/:id/gsc/connect?return_to=  `{ url }`
 *   POST   /api/marketing/seo/sites/:id/gsc/sync                 `{ source, checked, updated, skipped, rows,
 *                                                                   charged_cents, gsc, top_queries }`
 *   DELETE /api/marketing/seo/sites/:id/gsc
 *   POST   /api/marketing/seo/sites/:id/keywords                  `{ keywords, source: 'gsc' }`
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { webPathOf } from '../../nav.js';
import { call } from '../../../desktop.js';
import { NetworkMark } from '../../NetworkMark.jsx';
import { Badge, Icon, Panel, StatusBadge, Table, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { RowButton } from './_parts.jsx';
import { connectionLine, keyOf, percent, positionText, syncSentence } from './_seo-sc-model.js';
import './seo-b.css';

/** The searches Google reported most in the last 28 days; each can be followed as a keyword. */
function TopQueries({ site, queries }) {
  const base = `/marketing/seo/sites/${site.id}`;
  const kws = useLoad(() => api.get(`${base}/keywords`, { limit: 200 }), [site.id]);
  const followed = new Set(listOf(kws.data).map((k) => keyOf(k.keyword)));
  const { run, busy } = useAct();
  const follow = async (q) => {
    if (await run(() => api.post(`${base}/keywords`, { keywords: [q.query], source: 'gsc' }), `"${q.query}" is now followed.`))
      kws.reload(true);
  };
  if (!queries.length) return <p className="muted se-pad">Google reported no search for the last 28 days.</p>;
  return (
    <Table
      label="Top searches of the last 28 days"
      rows={queries}
      keyOf={(q) => q.query}
      cols={[
        { key: 'query', label: 'Search' },
        { key: 'clicks', label: 'Clicks', align: 'right', render: (q) => fmt.num(q.clicks) },
        { key: 'impressions', label: 'Times shown', align: 'right', render: (q) => fmt.num(q.impressions) },
        { key: 'ctr', label: 'Pressed', align: 'right', render: (q) => percent(q.ctr) || 'Not known' },
        { key: 'position', label: 'Position', align: 'right', render: (q) => positionText(q.position) || 'Not known' },
        {
          key: 'follow',
          label: '',
          align: 'right',
          render: (q) =>
            followed.has(keyOf(q.query)) ? (
              <Badge tone="info" status="followed">
                Followed
              </Badge>
            ) : (
              <RowButton icon="plus" label={`Follow ${q.query}`} disabled={busy} onClick={() => follow(q)} />
            ),
        },
      ]}
    />
  );
}

/**
 * @param {{ site: object, onChanged: () => void, onSynced?: () => void }} props
 *   `onChanged`: the website is read again (connected, disconnected, or the person came back from Google)
 *   `onSynced`: a sync ended; the history below is read again
 */
export function ConsoleCard({ site, onChanged, onSynced }) {
  const { product, page } = useOrkosi();
  const base = `/marketing/seo/sites/${site.id}`;
  const connected = Boolean(site.gsc_connected || site.gsc?.connected);
  const [opened, setOpened] = useState(false);
  const [synced, setSynced] = useState(null);
  const [confirm, confirming] = useConfirm();
  const { run, busy } = useAct();

  const open = async () => {
    const back = webPathOf(page, product);
    const out = await run(() => api.get(`${base}/gsc/connect`, back ? { return_to: back } : undefined));
    if (!out?.url) return;
    await call('open:external', out.url).catch(() => {});
    setOpened(true);
  };
  const sync = async () => {
    const out = await run(() => api.post(`${base}/gsc/sync`, {}), 'Read from Google.');
    if (!out) return;
    setSynced(out.data || out);
    onChanged();
    onSynced?.();
  };
  const disconnect = async () => {
    const body = `${site.url} stops being read from Google. The keywords you follow are kept, and you can connect it again.`;
    if (!(await confirm({ title: 'Disconnect Search Console?', body, yes: 'Disconnect', danger: true }))) return;
    if (await run(() => api.del(`${base}/gsc`), 'Search Console disconnected.')) {
      setSynced(null);
      onChanged();
    }
  };
  const lastSync = synced?.gsc?.last_sync_at || site.gsc?.last_sync_at || site.gsc_last_sync_at || null;
  const error = site.gsc?.last_error;

  return (
    <Panel
      title="Google Search Console"
      hint="Real clicks, times shown and positions from Google. It is free, and the most exact source for the positions."
      flush={Boolean(synced?.top_queries?.length)}
      actions={
        <>
          <button type="button" className={`btn btn-sm ${connected ? '' : 'btn-primary'}`} disabled={busy} onClick={open}>
            <Icon name="external-link" /> {connected ? 'Reconnect' : 'Connect with Google'}
          </button>
          {connected && (
            <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={sync}>
              <Icon name="refresh-cw" /> Sync now
            </button>
          )}
          {connected && (
            <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={disconnect}>
              Disconnect
            </button>
          )}
        </>
      }
    >
      {confirming}
      <div className="se-connection" data-state={connected ? 'connected' : 'disconnected'}>
        <NetworkMark id="googlesearchconsole" size={20} label="Google Search Console" />
        <div className="se-two">
          <strong>{connected ? 'Connected' : 'Not connected'}</strong>
          <span className="muted">{connectionLine(site, lastSync ? fmt.ago(lastSync) : null)}</span>
          {error && <span className="se-warn">Google answered: {error}</span>}
        </div>
        <StatusBadge status={connected ? 'connected' : 'disconnected'} label={connected ? 'Connected' : 'Not connected'} />
      </div>
      {!connected && (
        <p className="muted se-connection-note">
          {opened
            ? 'Google asks you to agree on its own page, in the browser. Once you are back here, press the button.'
            : 'Google asks you to agree on its own page, which opens in the browser. Connected it already, on the website or elsewhere?'}{' '}
          <button type="button" className="btn btn-sm" onClick={onChanged}>
            {opened ? 'I am done, look again' : 'Look again'}
          </button>
        </p>
      )}
      {synced && (
        <p className="muted se-connection-note" role="status">
          {syncSentence(synced)}
        </p>
      )}
      {synced && Array.isArray(synced.top_queries) && <TopQueries site={site} queries={synced.top_queries} />}
    </Panel>
  );
}
