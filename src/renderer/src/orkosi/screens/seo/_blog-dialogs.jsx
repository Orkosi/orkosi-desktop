/**
 * _blog-dialogs.jsx — the small windows of the article editor: publish it later (a moment still to come), share it
 * on social (a draft post per chosen account, with what came of it), and the address of a link being written.
 *
 *   POST /api/marketing/blog/:id/share     `{ account_ids }` → 201 `{ created: [...], skipped: [{ account_id, reason }] }`
 *   GET  /api/marketing/social/accounts?product_slug
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { NetworkMark } from '../../NetworkMark.jsx';
import { Field, Load, Modal, Skeleton, useAct, useLoad } from '../../kit.jsx';
import { captionPreview, scheduleProblem } from './_blog-helpers.js';

/** `2026-12-22T14:05` in this computer's time, as the date field writes it. */
export const localInput = (date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

/** `at`: the moment the box starts on; `move`: the article already has a day (the words say so). */
export function Schedule({ at, move = Boolean(at), title, onClose, onPick, busy }) {
  const [value, setValue] = useState(localInput(at ? new Date(at) : new Date(Date.now() + 24 * 3600000)));
  const problem = scheduleProblem(value);
  return (
    <Modal
      title={move ? 'Move this article' : 'Publish it later'}
      hint={title || 'It goes out on its own at that moment, on the website and on the connected blogs.'}
      onClose={onClose}
      onSubmit={() => onPick(new Date(value).toISOString())}
      yes={move ? 'Move it' : 'Schedule it'}
      busy={busy}
      disabled={Boolean(problem)}
    >
      <Field label="Day and time" hint="In your own time. The article goes out on its own at that time." error={problem || undefined}>
        <input
          className="input"
          type="datetime-local"
          value={value}
          min={localInput(new Date())}
          onChange={(e) => setValue(e.target.value)}
        />
      </Field>
    </Modal>
  );
}

/** Why an account cannot take the post, in words; null when it can. */
const unusable = (a) => {
  if (a.status && a.status !== 'active' && a.status !== 'connected') return 'Not connected any more.';
  if (a.can_post === false || a.posting_enabled === false) return 'Posting is not allowed on this account.';
  return null;
};

export function Share({ article, max, onClose }) {
  const { product, go } = useOrkosi();
  const accounts = useLoad(() => api.get('/marketing/social/accounts', { product_slug: product.slug }), [product.slug]);
  const [picked, setPicked] = useState([]);
  const [result, setResult] = useState(null);
  const { run, busy } = useAct();
  const rows = listOf(accounts.data, 'accounts');
  const full = max && picked.length >= max;
  const share = async () => {
    const out = await run(() => api.post(`/marketing/blog/${article.id}/share`, { account_ids: picked }));
    if (out) setResult(itemOf(out));
  };
  if (result)
    return (
      <Modal title="The posts are drafted" onClose={onClose} footer={null}>
        <p>
          {result.created?.length || 0} draft post{result.created?.length === 1 ? '' : 's'} wait under Social. Read them before they go out.
        </p>
        {result.skipped?.length > 0 && (
          <ul className="bl-list">
            {result.skipped.map((s) => (
              <li key={s.account_id}>
                <span className="muted">{rows.find((a) => a.id === s.account_id)?.display_name || `Account ${s.account_id}`}:</span>{' '}
                {s.reason}
              </li>
            ))}
          </ul>
        )}
        <div className="row end">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Close
          </button>
          <button type="button" className="btn btn-primary" onClick={() => go('social')}>
            Review the drafts
          </button>
        </div>
      </Modal>
    );
  return (
    <Modal
      title="Share it on social"
      hint="Orkosi drafts a post for each account. Nothing is posted yet."
      onClose={onClose}
      onSubmit={share}
      yes="Draft the posts"
      busy={busy}
      disabled={!picked.length}
    >
      <pre className="bl-caption">{captionPreview(article)}</pre>
      <Load
        state={accounts}
        skeleton={<Skeleton lines={3} />}
        isEmpty={() => !rows.length}
        empty={
          <p className="muted">
            No social account is connected.{' '}
            <button type="button" className="btn btn-sm" onClick={() => go('social')}>
              Go to Social
            </button>
          </p>
        }
      >
        {() => (
          <div className="bl-accounts">
            {rows.map((a) => {
              const why = unusable(a);
              const on = picked.includes(a.id);
              return (
                <label key={a.id} className={`bl-account ${why ? 'is-off' : ''}`}>
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={Boolean(why) || (!on && full)}
                    onChange={() => setPicked(on ? picked.filter((x) => x !== a.id) : [...picked, a.id])}
                  />
                  <NetworkMark id={a.platform} size={16} />
                  <span className="bl-account-words">
                    <span>{a.display_name || a.handle}</span>
                    <span className="muted">{why || a.handle || ''}</span>
                  </span>
                </label>
              );
            })}
            {max && <p className="se-note">Up to {max} accounts at a time.</p>}
          </div>
        )}
      </Load>
    </Modal>
  );
}

/** The address of a link being written around `words`. */
export function LinkAsk({ words, onClose, onPick }) {
  const [url, setUrl] = useState('https://');
  const ok = /^https?:\/\/\S+\.\S+/i.test(url.trim()) || /^\/\S*/.test(url.trim());
  return (
    <Modal
      title="Add a link"
      hint={words ? `On "${words}".` : 'The words are written for you; change them after.'}
      onClose={onClose}
      onSubmit={() => onPick(url.trim())}
      yes="Add it"
      disabled={!ok}
    >
      <Field label="Address" hint="A full address, or a page of your own site such as /pricing.">
        <input className="input" autoFocus value={url} onChange={(e) => setUrl(e.target.value)} />
      </Field>
    </Modal>
  );
}
