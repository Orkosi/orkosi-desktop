/**
 * _social-accounts.jsx: the Accounts tab of Social: one block per network with its real mark, the sentence of a network
 * that is soon or not switched on, and each connected account with its picture, handle, kind, followers and state,
 * with what can be done to it: its settings, pause or resume, check the login, disconnect. Reads its own data.
 *
 *   GET  /marketing/social/accounts ?product_slug=   → { items: [Account] }
 *   GET  /marketing/social/platforms                 → { items: [{ id, label, connect, configured, awaiting_review, soon_reason, metrics }] }
 *   POST /marketing/social/accounts/:id/refresh | pause | resume · DELETE /marketing/social/accounts/:id
 * Connecting is `_social-account-connect.jsx`; the settings dialog `_social-account-settings.jsx`.
 */
import { useState } from 'react';
import { api, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Empty, Failed, Icon, Picture, Skeleton, StatusBadge, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { NetworkMark } from '../../NetworkMark.jsx';
import { SOCIAL } from './_social-compose.jsx';
import { ConnectAccount, ConnectPicker } from './_social-account-connect.jsx';
import { AccountSettings } from './_social-account-settings.jsx';
import {
  accountMetricsUnsupported,
  accountName,
  accountNeedsSetup,
  closedToConnect,
  hasSettings,
  kindOf,
  networkSoon,
  reviewNotice,
  rowReviewNote,
} from './_social-review.js';
import './social-acct.css';

/** The state of an account in a word: a connected one says so, an expired one says what to do. */
const STATE_LABEL = { active: 'Connected', expired: 'Connect again', pending: 'Being set up', error: 'Needs a look' };

function Account({ account, catalogue, onChanged, onReconnect }) {
  const [settings, setSettings] = useState(false);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const base = `${SOCIAL}/accounts/${seg(account.id)}`;
  const name = accountName(account);
  const paused = account.status === 'paused';
  const canPause = !account.status || account.status === 'active';
  const act = async (work, done) => (await run(work, done)) && onChanged();
  const needs = accountNeedsSetup(account);
  const unsupported = accountMetricsUnsupported(account, catalogue);
  const btn = (label, icon, onClick, more = {}) => (
    <button type="button" className="icon-btn" aria-label={label} title={label} disabled={busy} onClick={onClick} {...more}>
      <Icon name={icon} />
    </button>
  );
  return (
    <div className="sa-account" data-account={account.id}>
      {asking}
      <Picture src={account.avatar_url} size={24} fallback={<Icon name="at-sign" size={13} />} />
      <span className="sa-words">
        <span className="sa-name" title={account.display_name || ''}>
          {name}
          {kindOf(account) && <span className="sa-kind">{kindOf(account)}</span>}
        </span>
        {account.display_name && account.handle && <span className="muted">{account.display_name}</span>}
      </span>
      <span className="sa-side">
        {account.followers_count !== null && account.followers_count !== undefined && (
          <span className="sa-count">{fmt.num(account.followers_count)} followers</span>
        )}
        {account.test_account && <StatusBadge status="draft" label="Test account" />}
        <StatusBadge status={account.status || 'active'} label={STATE_LABEL[account.status || 'active']} />
        {hasSettings(account.platform) && btn(`Settings of ${name}`, 'cog', () => setSettings(true))}
        {(paused || canPause) &&
          btn(paused ? `Resume ${name}` : `Pause ${name}`, paused ? 'play' : 'circle-stop', async () => {
            if (paused) return act(() => api.post(`${base}/resume`), 'Posts go out here again.');
            const yes = await confirm({
              title: `Pause ${name}?`,
              body: 'It stays connected and keeps its posts and history. Nothing is published to it until you resume it; posts already scheduled for it stay in your calendar and will not go out here while it is paused.',
              yes: 'Pause',
            });
            return yes && act(() => api.post(`${base}/pause`), 'Nothing goes out here until you resume it.');
          })}
        {account.status === 'expired' || account.status === 'error' || account.status === 'disconnected'
          ? btn(`Connect ${name} again`, 'refresh-cw', onReconnect)
          : btn(`Check ${name}`, 'refresh-cw', () => act(() => api.post(`${base}/refresh`), 'Checked with the network.'), {
              disabled: busy || paused,
              title: paused ? 'Resume this account to check its login' : `Check ${name}`,
            })}
        {btn(`Disconnect ${name}`, 'trash-2', async () => {
          const yes = await confirm({
            title: `Disconnect ${name}?`,
            body: 'Posts scheduled for it do not go out, and its messages no longer arrive in the inbox. What is already on the network stays there.',
            yes: 'Disconnect',
            danger: true,
          });
          return yes && act(() => api.del(base), 'Disconnected.');
        })}
      </span>
      {paused && <span className="sa-line muted">Paused. Nothing is published to this account until you resume it.</span>}
      {account.last_error && account.status !== 'active' && (
        <span className="sa-line cm-note is-bad" title={account.last_error}>
          {account.last_error}
        </span>
      )}
      {needs && (
        <button type="button" className="sa-line sa-link" onClick={() => setSettings(true)}>
          {needs}
        </button>
      )}
      {unsupported && <span className="sa-line muted">{unsupported}</span>}
      {settings && (
        <AccountSettings
          account={account}
          onClose={() => setSettings(false)}
          onSaved={() => {
            setSettings(false);
            onChanged();
          }}
        />
      )}
    </div>
  );
}

function Network({ network, accounts, catalogue, onConnect, onChanged }) {
  const soon = networkSoon(network);
  const closed = closedToConnect(network);
  const note = rowReviewNote(network);
  return (
    <section className="sa-network" aria-label={network.label} data-network={network.id}>
      <div className="sa-network-head">
        <NetworkMark id={network.id} size={18} tile />
        <div className="sa-words">
          <h3>
            {network.label}
            {soon && <StatusBadge status="pending" label="Soon" />}
          </h3>
          {!accounts.length && !soon && (
            <span className="muted">{network.configured === false ? 'Not available yet' : 'Not connected'}</span>
          )}
          {note && <span className="muted">{note}</span>}
        </div>
        {!closed && (
          <span className="cm-actions">
            <button
              type="button"
              className={`btn btn-sm ${accounts.length ? '' : 'btn-primary'}`}
              aria-label={`${accounts.length ? 'Add another account of' : 'Connect'} ${network.label}`}
              onClick={() => onConnect(network)}
            >
              <Icon name="plus" /> {accounts.length ? 'Add' : 'Connect'}
            </button>
          </span>
        )}
      </div>
      {accounts.map((a) => (
        <Account key={a.id} account={a} catalogue={catalogue} onChanged={onChanged} onReconnect={() => onConnect(network)} />
      ))}
    </section>
  );
}

/** The whole tab. `onChanged` tells the host an account was connected, paused or removed (its count changes). */
export function SocialAccounts({ onChanged }) {
  const { product, params, toast } = useOrkosi();
  const state = useLoad(
    () => Promise.all([api.get(`${SOCIAL}/accounts`, { product_slug: product.slug }), api.get(`${SOCIAL}/platforms`)]),
    [product.slug],
  );
  const [connecting, setConnecting] = useState(null); // the network being connected
  const [pending, setPending] = useState(params?.connect ? String(params.connect) : null); // a picker to finish
  const changed = () => {
    state.reload(true);
    onChanged?.();
  };
  if (state.error) return <Failed error={state.error} onRetry={state.reload} />;
  if (state.data === undefined)
    return (
      <div className="sa-networks">
        <Skeleton card height={64} />
        <Skeleton card height={64} />
        <Skeleton card height={64} />
      </div>
    );
  const [accounts, platforms] = state.data.map((b) => listOf(b));
  const catalogue = Object.fromEntries(platforms.map((p) => [p.id, p]));
  const waiting = reviewNotice(platforms);
  // a network the person already has an account on comes first; the rest in the server's order
  const shown = [...platforms].sort(
    (a, b) => Number(accounts.some((x) => x.platform === b.id)) - Number(accounts.some((x) => x.platform === a.id)),
  );
  return (
    <div className="ok-stack">
      {!platforms.length && (
        <Empty icon="plug" title="No network to connect yet">
          Orkosi has no social network switched on for this workspace. Ask its owner.
        </Empty>
      )}
      {!accounts.length && platforms.length > 0 && (
        <Empty icon="at-sign" title="No account is connected yet">
          Connect a network below: it asks for your permission on its own page, in your browser, and the account appears here by itself.
        </Empty>
      )}
      {waiting && (
        <p className="sa-notice" role="status">
          <Icon name="info" size={13} /> <span>{waiting}</span>
        </p>
      )}
      <div className="sa-networks">
        {shown.map((p) => (
          <Network
            key={p.id}
            network={p}
            accounts={accounts.filter((a) => a.platform === p.id)}
            catalogue={catalogue}
            onConnect={setConnecting}
            onChanged={changed}
          />
        ))}
      </div>
      {connecting && (
        <ConnectAccount
          network={connecting}
          onClose={() => setConnecting(null)}
          onDone={() => {
            toast(`${connecting.label} is connected.`, 'ok');
            setConnecting(null);
            changed();
          }}
          onPending={(id) => {
            setConnecting(null);
            setPending(id);
          }}
        />
      )}
      {pending && (
        <ConnectPicker
          pendingId={pending}
          onClose={() => setPending(null)}
          onConnected={() => {
            setPending(null);
            changed();
          }}
        />
      )}
    </div>
  );
}
