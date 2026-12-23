/**
 * _social-account-connect.jsx: connecting a social account from the Accounts tab of Social. The network asks for its
 * permission on its own page, in the person's browser: the app never handles a network's password.
 *
 *   POST /white-label/links { network, account?, product_slug }   → { id, url }: the page to open in the browser
 *   GET  /white-label/links/:id                                   → { state, account_id, error_message }: asked every few
 *        seconds while the connection is under way, and no longer once it is settled (completed, failed, expired, revoked)
 *   GET/POST /marketing/social/accounts/connect/pending/:id        the picker after a login that found several Pages,
 *        company pages or communities: shown in the app when a pending id is known (`pending_connect_id` on the link,
 *        or the `connect` param the page was opened with). The real server's link answer does not name it yet.
 *   POST /marketing/social/accounts/credentials                    a network connected with the details it asks for
 */
import { useEffect, useRef, useState } from 'react';
import { call } from '../../../desktop.js';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Icon, Modal, Picture, Skeleton, fmt, useAct, useLoad } from '../../kit.jsx';
import { NetworkMark } from '../../NetworkMark.jsx';
import { networkLabel } from '../../network-marks.js';
import { FormModal } from './_parts.jsx';
import { SOCIAL } from './_social-compose.jsx';
import { PICKER_HELP, choiceLine, connectNoticeOf, linkSettled, loginKinds, pickerDefaults } from './_social-review.js';

const LOOK_EVERY_MS = 3000;
const LOOK_FOR_MS = 10 * 60 * 1000; // the link itself lives about an hour; the app stops looking after ten minutes

/** The details a network asks for instead of a login (Bluesky, Telegram, Mastodon…). */
function WithDetails({ network, onClose, onDone }) {
  const { product } = useOrkosi();
  return (
    <FormModal
      title={`Connect ${network.label}`}
      hint={connectNoticeOf(network) || 'Orkosi keeps only the login the network gives back, never a password.'}
      yes="Connect"
      fields={(network.connect.fields || []).map((f) => ({
        key: f.key,
        label: f.label,
        required: f.required,
        placeholder: f.placeholder,
        type: f.secret ? 'password' : 'text',
        empty: '',
      }))}
      onClose={onClose}
      onSave={async (credentials) => {
        await api.post(`${SOCIAL}/accounts/credentials`, { platform: network.id, credentials, product_slug: product.slug });
        onDone();
      }}
    />
  );
}

/**
 * The login on the network's own page: opened in the browser, then the app looks by itself until the network answered.
 * A login that found several accounts to choose from opens the picker here.
 */
function WithSignIn({ network, onClose, onDone, onPending }) {
  const { product } = useOrkosi();
  const { run, busy } = useAct();
  const kinds = loginKinds(network);
  const [kind, setKind] = useState(kinds[0]?.id || '');
  const [link, setLink] = useState(null); // the link once the browser was opened
  const [now, setNow] = useState(null); // its last known state
  const [since, setSince] = useState(0);
  const timer = useRef(null);
  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);
  const look = async (id) => {
    const got = await api
      .get(`/white-label/links/${seg(id)}`)
      .then(itemOf)
      .catch(() => null);
    if (!got) return;
    setNow(got);
    if (linkSettled(got.state)) {
      stop();
      if (got.state === 'completed') onDone(got.account_id);
    }
    if (got.pending_connect_id) {
      stop();
      onPending(String(got.pending_connect_id));
    }
  };
  const start = async () => {
    const made = await run(() =>
      api.post('/white-label/links', { network: network.id, product_slug: product.slug, ...(kind ? { account: kind } : {}) }).then(itemOf),
    );
    if (!made?.url) return;
    setLink(made);
    setNow(null);
    setSince(Date.now());
    await call('open:external', made.url).catch(() => {});
    stop();
    timer.current = setInterval(() => {
      if (Date.now() - since > LOOK_FOR_MS) return stop();
      return look(made.id);
    }, LOOK_EVERY_MS);
  };
  const failed = now && ['failed', 'expired', 'revoked'].includes(now.state);
  const words = !link
    ? null
    : failed
      ? now.error_message ||
        (now.state === 'failed'
          ? `${network.label} did not finish the connection. Open it again.`
          : 'That page is no longer open to use. Open it again.')
      : `Finish in your browser. This window notices the new account by itself.`;
  return (
    <Modal
      title={`Connect ${network.label}`}
      hint={
        connectNoticeOf(network, kind || null) ||
        `You sign in at ${network.label} and choose what Orkosi may do. Orkosi never sees your password.`
      }
      onClose={() => {
        stop();
        onClose();
      }}
      footer={
        <div className="row end">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Close
          </button>
          <button type="button" className={`btn ${link && !failed ? '' : 'btn-primary'}`} disabled={busy} onClick={start}>
            {link ? 'Open it again' : 'Continue in the browser'} <Icon name="external-link" size={12} />
          </button>
          {link && !failed && (
            <button type="button" className="btn" disabled={busy} onClick={() => look(link.id)}>
              <Icon name="refresh-cw" /> Look now
            </button>
          )}
        </div>
      }
    >
      <div className="ok-stack">
        <div className="row">
          <NetworkMark id={network.id} size={22} tile />
          <span>{network.label}</span>
        </div>
        {kinds.length > 1 && !link && (
          <label className="ok-field">
            <span className="ok-field-label">What to connect</span>
            <select className="select" value={kind} onChange={(e) => setKind(e.target.value)}>
              {kinds.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.label}
                </option>
              ))}
            </select>
          </label>
        )}
        {words && (
          <p className={failed ? 'cm-note is-bad' : 'cm-note'} role="status">
            {!failed && <Icon name="loader-circle" className="spin" />} {words}
          </p>
        )}
      </div>
    </Modal>
  );
}

/** After a login that manages several Pages, company pages, locations or communities: which become accounts. */
export function ConnectPicker({ pendingId, onClose, onConnected }) {
  const pending = useLoad(() => api.get(`${SOCIAL}/accounts/connect/pending/${seg(pendingId)}`).then(itemOf), [pendingId]);
  const [picked, setPicked] = useState(null); // null = the defaults, until a box is touched
  const { run, busy } = useAct();
  const platform = pending.data?.platform;
  const choices = pending.data?.choices || [];
  const chosen = picked ?? pickerDefaults(platform, choices);
  const toggle = (id) => setPicked(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
  const connect = async () => {
    const out = await run(
      () => api.post(`${SOCIAL}/accounts/connect/pending/${seg(pendingId)}`, { choice_ids: chosen }),
      `${chosen.length === 1 ? 'The account is' : `${chosen.length} accounts are`} connected.`,
    );
    if (out) onConnected(out);
  };
  return (
    <Modal
      title="Choose what to connect"
      hint={PICKER_HELP[platform] || 'Pick the accounts to connect.'}
      onClose={onClose}
      onSubmit={connect}
      yes={chosen.length ? `Connect ${chosen.length} ${networkLabel(platform)}${chosen.length > 1 ? ' accounts' : ''}` : 'Connect'}
      busy={busy}
      disabled={!chosen.length || pending.loading}
    >
      {pending.loading && <Skeleton rows={2} cols={2} />}
      {pending.error && (
        <p className="cm-note is-bad" role="alert">
          {pending.error.message}
        </p>
      )}
      {!pending.loading && !pending.error && !choices.length && <p className="muted">Nothing to connect for this login.</p>}
      <div className="sa-choices">
        {choices.map((c) => {
          const id = String(c.id);
          const on = chosen.includes(id);
          return (
            <label key={id} className={`sa-choice ${on ? 'is-on' : ''}`}>
              <input type="checkbox" checked={on} onChange={() => toggle(id)} aria-label={`Connect ${c.name || id}`} />
              <Picture src={c.avatar_url} size={32} fallback={<Icon name="at-sign" />} />
              <span className="sa-words">
                <span>{c.name || id}</span>
                <span className="muted">{choiceLine(c, fmt.num)}</span>
              </span>
            </label>
          );
        })}
      </div>
    </Modal>
  );
}

/** The right way for a network: its details, or its own sign-in page. */
export function ConnectAccount({ network, onClose, onDone, onPending }) {
  return network.connect?.mode === 'credentials' ? (
    <WithDetails network={network} onClose={onClose} onDone={onDone} />
  ) : (
    <WithSignIn network={network} onClose={onClose} onDone={onDone} onPending={onPending} />
  );
}
