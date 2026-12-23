/**
 * _social-compose-networks.jsx: the networks of a post being written. Chips with each network's own mark for the
 * connected ones (a network with two accounts says which); "Connect …" for the networks still open. Under the text,
 * the live counter of every connected network: what that network really receives (its own text when there is one,
 * the signature, the link, the hashtags), counted the way it counts (_social-platforms.js countChars). Then a
 * different text or media for one network, and the preview: the post as one network gets it, in a plain frame.
 */
import { useState } from 'react';
import { NetworkMark } from '../../NetworkMark.jsx';
import { Field, Icon, Meter, Toggle } from '../../kit.jsx';
import { Pick } from './_parts.jsx';
import { MediaField, Thumb } from './_social-compose-media.jsx';
import { networkCount, textForNetwork, threadModeText } from './_social-planning.js';
import { countChars, limitsOf } from './_social-platforms.js';

/** The chips: connected networks to tick, the others to connect. */
export function NetworkChips({ connected, offered, selected, onToggle, onConnect }) {
  return (
    <div className="sc-chips" role="group" aria-label="Networks this post goes to">
      {connected.map((p) => {
        const on = selected.includes(p.id);
        return (
          <button key={p.id} type="button" className={`sc-chip ${on ? 'is-on' : ''}`} aria-pressed={on} onClick={() => onToggle(p.id)}>
            <NetworkMark id={p.id} size={14} />
            {p.label}
          </button>
        );
      })}
      {offered.length > 0 && (
        <span className="muted sc-help">
          {connected.length > 0 && ' · '}
          {offered.slice(0, 3).map((p, n) => (
            <span key={p.id}>
              {n > 0 && ', '}
              <button type="button" className="sc-link" onClick={() => onConnect?.(p.id)}>
                Connect {p.label}
              </button>
            </span>
          ))}
          {offered.length > 3 && ` and ${offered.length - 3} more in Accounts`}
        </span>
      )}
    </div>
  );
}

/** A network with more than one connected account: which one this post goes through. */
export function AccountPicks({ accounts, selected, pinned, onPin }) {
  const rows = selected
    .map((id) => ({ id, own: accounts.filter((a) => a.platform === id && a.status === 'active') }))
    .filter((r) => r.own.length > 1);
  if (!rows.length) return null;
  return (
    <div className="sc-two">
      {rows.map(({ id, own }) => {
        const chosen = own.find((a) => pinned.includes(Number(a.id))) || own[0];
        return (
          <Field key={id} label={`Account on ${own[0].platform_label || id}`}>
            <Pick
              label={`Account on ${id}`}
              value={String(chosen.id)}
              onChange={(next) => onPin([...pinned.filter((n) => !own.some((a) => Number(a.id) === n)), Number(next)])}
              options={own.map((a) => ({ id: String(a.id), label: a.display_name || a.handle }))}
            />
          </Field>
        );
      })}
    </div>
  );
}

/** One network's live counter: used of allowed, as that network counts, with a thin bar. */
function Counter({ platform, text, enabled, catalogue }) {
  const limit = limitsOf(platform.id, catalogue).maxChars;
  const n = countChars(platform.id, text);
  const over = limit ? n > limit : false;
  return (
    <div
      className={`sc-counter ${enabled ? '' : 'is-off'}`}
      data-network={platform.id}
      aria-label={`${platform.label}: ${n} of ${limit ?? 'any'} characters`}
    >
      <div className="sc-counter-head">
        <span>
          <NetworkMark id={platform.id} size={13} />
          {platform.label}
        </span>
        <span className={`sc-num ${over ? 'is-over' : ''}`}>
          {n.toLocaleString()}/{limit ? limit.toLocaleString() : '∞'}
        </span>
      </div>
      {limit ? <Meter value={n} of={limit} /> : null}
    </div>
  );
}

/**
 * The counters of every connected network, and a different text or media for one of them.
 * `post`: `{ content, link_url, hashtags }`; `signatureFor(id)` the signature that network carries.
 */
export function NetworkText({
  connected,
  selected,
  post,
  overrides,
  onOverride,
  mediaOverrides,
  onMediaOverride,
  signatureFor,
  catalogue,
  onBusy,
}) {
  const [open, setOpen] = useState([]);
  const chosen = connected.filter((p) => selected.includes(p.id));
  const optsFor = (id) => ({ override: overrides[id], signature: signatureFor(id), catalogue });
  const editing = chosen.filter((p) => open.includes(p.id) || String(overrides[p.id] || '').trim() || Array.isArray(mediaOverrides[p.id]));
  const close = (id) => {
    onOverride(id, '');
    onMediaOverride(id, null);
    setOpen((cur) => cur.filter((x) => x !== id));
  };
  return (
    <>
      <div className="sc-counters">
        {connected.map((p) => (
          <Counter
            key={p.id}
            platform={p}
            text={textForNetwork(post, p.id, optsFor(p.id))}
            enabled={selected.includes(p.id)}
            catalogue={catalogue}
          />
        ))}
      </div>
      {chosen.length > 0 && chosen.some((p) => !editing.includes(p)) && (
        <p className="muted sc-help">
          Different text or media for one network:{' '}
          {chosen
            .filter((p) => !editing.includes(p))
            .map((p, n) => (
              <span key={p.id}>
                {n > 0 && ', '}
                <button type="button" className="sc-link" onClick={() => setOpen((cur) => [...cur, p.id])}>
                  {p.label}
                </button>
              </span>
            ))}
        </p>
      )}
      {editing.map((p) => {
        const count = networkCount(post, p.id, optsFor(p.id));
        return (
          <div key={p.id} className="sc-block" data-own={p.id}>
            <div className="sc-block-head">
              <h3>
                <NetworkMark id={p.id} size={14} /> Text for {p.label}
              </h3>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Use the shared text and media on ${p.label}`}
                onClick={() => close(p.id)}
              >
                <Icon name="x" />
              </button>
            </div>
            <textarea
              className="textarea input"
              rows={3}
              value={overrides[p.id] || ''}
              aria-label={`Text for ${p.label}`}
              placeholder={`Leave empty to post the shared text on ${p.label}`}
              onChange={(e) => onOverride(p.id, e.target.value)}
            />
            <p className={`sc-num sc-help ${count.over ? 'is-over' : ''}`}>
              {count.used.toLocaleString()} of {Number.isFinite(count.limit) ? count.limit.toLocaleString() : 'any'} characters on {p.label}
              , with link, hashtags and signature
            </p>
            <Toggle
              checked={Array.isArray(mediaOverrides[p.id])}
              label={`Different media on ${p.label}`}
              onChange={(on) => onMediaOverride(p.id, on ? () => [] : null)}
            />
            {Array.isArray(mediaOverrides[p.id]) && (
              <>
                <MediaField
                  id={`own-media-${p.id}`}
                  label={`Media on ${p.label}`}
                  media={mediaOverrides[p.id]}
                  onChange={(update) => onMediaOverride(p.id, update)}
                  onBusy={onBusy}
                  compact
                />
                {mediaOverrides[p.id].length === 0 && (
                  <p className="muted sc-help">Nothing added: the post goes out on {p.label} without media.</p>
                )}
              </>
            )}
          </div>
        );
      })}
    </>
  );
}

/**
 * The preview: the post as one network gets it. `networkFor(id)` answers `{ platform, text, media }`
 * (_social-planning.js previewNetwork); `accountOf(id)` the account it goes through; `thread` the parts and the
 * first comment, said the way the capabilities say that network carries them.
 */
export function Preview({ networks, networkFor, accountOf, catalogue, capabilities, parts = [], firstComment = '' }) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState(null);
  const current = networks.find((p) => p.id === picked) || networks[0];
  if (!current) return null;
  const shown = networkFor(current.id);
  const account = accountOf(current.id);
  const limit = limitsOf(current.id, catalogue).maxChars;
  const used = countChars(current.id, shown.text);
  const mode = capabilities?.platforms?.[current.id]?.thread || 'none';
  const extras = parts.some((p) => String(p.text || '').trim() || p.media?.length) || String(firstComment || '').trim();
  return (
    <div className="ok-stack">
      <div>
        <button type="button" className="btn btn-sm" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <Icon name={open ? 'eye-off' : 'eye'} /> {open ? 'Hide preview' : 'Preview'}
        </button>
      </div>
      {open && (
        <div className="ok-stack" data-preview={current.id}>
          {networks.length > 1 && (
            <div className="sc-chips" role="group" aria-label="Network to preview">
              {networks.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`sc-chip ${p.id === current.id ? 'is-on' : ''}`}
                  aria-pressed={p.id === current.id}
                  onClick={() => setPicked(p.id)}
                >
                  <NetworkMark id={p.id} size={14} />
                  {p.label}
                </button>
              ))}
            </div>
          )}
          <section className="sc-preview" aria-label={`Preview on ${current.label}`}>
            <div className="sc-preview-head">
              <NetworkMark id={current.id} size={16} />
              {current.label}
              {account && (
                <span className="muted">
                  {[account.display_name, account.handle && `@${String(account.handle).replace(/^@/, '')}`].filter(Boolean).join(' · ')}
                </span>
              )}
            </div>
            <p className="sc-preview-text">{shown.text || 'No text: this post is media only.'}</p>
            {limit && (
              <p className={`sc-num sc-help ${used > limit ? 'is-over' : ''}`}>
                {used.toLocaleString()} of {limit.toLocaleString()} characters
              </p>
            )}
            {shown.media.length > 0 && (
              <div className="sc-thumbs">
                {shown.media.map((m, i) => (
                  <Thumb key={`${m.url}-${i}`} item={m} big />
                ))}
              </div>
            )}
            {extras && <p className="muted sc-help">The extra parts and the first comment are {threadModeText(mode)}.</p>}
            {mode !== 'none' &&
              parts
                .filter((p) => String(p.text || '').trim() || p.media?.length)
                .map((part, i) => (
                  <div key={i} className="sc-preview-part">
                    <span className="muted sc-help">Part {i + 2}</span>
                    <p className="sc-preview-text">{part.text}</p>
                    {part.media?.length > 0 && (
                      <div className="sc-thumbs">
                        {part.media.map((m, n) => (
                          <Thumb key={`${m.url}-${n}`} item={m} />
                        ))}
                      </div>
                    )}
                  </div>
                ))}
            {mode !== 'none' && String(firstComment || '').trim() && (
              <div className="sc-preview-part">
                <span className="muted sc-help">
                  <Icon name="message-square" size={12} /> First comment
                </span>
                <p className="sc-preview-text">{firstComment}</p>
              </div>
            )}
          </section>
          <p className="muted sc-help">
            This is the text and the media {current.label} receives. {current.label} lays them out its own way.
          </p>
        </div>
      )}
    </div>
  );
}
