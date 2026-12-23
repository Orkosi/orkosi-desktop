/**
 * _social-compose-options.jsx: the extras of a post being written. What the post asks of each network beyond its
 * text and media (GET /marketing/social/network-options: who may reply on X, the title of a YouTube video, a story
 * on Instagram, an event on Google Business Profile), drawn from the server's own table, one closed section per
 * selected network that has options. The tags of the post (GET /tags), kept by the team, never published. And
 * "Shorten links": every link of the draft becomes a short one that counts its clicks (POST /links/shorten).
 */
import { useState } from 'react';
import { NetworkMark } from '../../NetworkMark.jsx';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Field, Icon, Skeleton, Toggle, useAct, useLoad } from '../../kit.jsx';
import { Pick } from './_parts.jsx';
import {
  hasLinkToShorten,
  hasOptions,
  indexNetworks,
  problemsByNetwork,
  pruneOptions,
  refusalWords,
  setOption,
  shortenDraft,
  shortenSummary,
  valueOf,
  visibleOptions,
} from './_social-compose-rules.js';

const SOCIAL = '/marketing/social';
const INPUT = { datetime: 'datetime-local', url: 'url', text: 'text' };

/** The fields of one network's options, from the server's definition: a choice, a switch, a text, a date, an address. */
function OptionFields({ network, values, onChange }) {
  return (
    <div className="sc-two">
      {visibleOptions(network, values).map((option) => {
        const value = valueOf(network, values, option.key);
        if (option.type === 'boolean')
          return (
            <Toggle
              key={option.key}
              checked={value === true}
              label={option.label}
              hint={option.help}
              onChange={(on) => onChange(option.key, on)}
            />
          );
        if (option.type === 'select')
          return (
            <Field key={option.key} label={option.label} hint={option.help}>
              <Pick
                label={`${network.label}: ${option.label}`}
                value={String(value)}
                onChange={(next) => onChange(option.key, next)}
                options={(option.choices || []).map((c) => ({ id: c.id, label: c.label || c.id }))}
              />
            </Field>
          );
        const length = String(value).trim().length;
        const over = Boolean(option.max) && length > option.max;
        return (
          <Field
            key={option.key}
            label={option.max ? `${option.label} (${length} of ${option.max})` : option.label}
            hint={option.help}
            error={over ? `At most ${option.max} characters.` : undefined}
          >
            <input
              className="input"
              type={INPUT[option.type] || 'text'}
              value={value}
              placeholder={option.type === 'url' ? 'https://' : undefined}
              onChange={(e) => onChange(option.key, e.target.value)}
            />
          </Field>
        );
      })}
    </div>
  );
}

/** What the post asks of each selected network; nothing when no selected network has options. */
export function NetworkOptions({ platforms, draft, onChange, accountIdOf }) {
  const tiktokAccount = platforms.includes('tiktok') ? (accountIdOf?.('tiktok') ?? null) : null;
  const table = useLoad(
    () => api.get(`${SOCIAL}/network-options`, tiktokAccount ? { account_id: tiktokAccount } : undefined),
    [tiktokAccount],
  );
  const networks = indexNetworks(itemOf(table.data));
  const shown = platforms.filter((id) => hasOptions(networks, id));
  if (table.loading && table.data === undefined && platforms.length) return <Skeleton lines={1} />;
  // the options are optional: a post without them goes out as usual, so a table that cannot be read only says so
  if (table.error && platforms.length)
    return (
      <p className="cm-note is-warn" role="status">
        The options of the networks could not be read: the post goes out with each network's usual settings.{' '}
        <button type="button" className="sc-link" onClick={() => table.reload()}>
          Try again
        </button>
      </p>
    );
  if (!shown.length) return null;
  const all = draft.networkOptions || {};
  const problems = problemsByNetwork(networks, draft, shown);
  return (
    <div className="ok-stack" aria-label="Network options">
      {shown.map((id) => {
        const network = networks[id];
        const count = Object.keys(pruneOptions(all, [id], networks)[id] || {}).length;
        return (
          <details key={id} className="sc-block" data-options={id}>
            <summary>
              <NetworkMark id={id} size={14} /> {network.label} options{count > 0 ? <span className="muted"> · {count} set</span> : null}
            </summary>
            <OptionFields
              network={network}
              values={all[id]}
              onChange={(key, value) => onChange((cur) => setOption(cur, network, key, value))}
            />
            {problems[id] && (
              <ul className="sc-problems" role="alert">
                {problems[id].map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}
          </details>
        );
      })}
    </div>
  );
}

/** The tags of the post: chips to tick. Nothing when the workspace has no tag yet. */
export function Tags({ value, onChange }) {
  const { product } = useOrkosi();
  const tags = useLoad(() => api.get(`${SOCIAL}/tags`, { product: product.slug }), [product.slug]);
  if (tags.loading && tags.data === undefined) return <Skeleton lines={1} />;
  const list = listOf(tags.data);
  if (!list.length) return null;
  const picked = (value || []).map(Number);
  return (
    <div className="ok-stack" aria-label="Tags">
      <span className="ok-field-label">
        Tags <span className="muted">· only your team sees them, they are not published</span>
      </span>
      <div className="sc-chips" role="group" aria-label="Tags of the post">
        {list.map((t) => {
          const on = picked.includes(Number(t.id));
          return (
            <button
              key={t.id}
              type="button"
              className={`sc-chip ${on ? 'is-on' : ''}`}
              aria-pressed={on}
              data-color={t.color || undefined}
              onClick={() => onChange(on ? picked.filter((id) => id !== Number(t.id)) : [...picked, Number(t.id)])}
            >
              <Icon name="tag" size={12} /> {t.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** "Shorten links": every link of the draft, in one call, becomes a short link that counts its clicks. */
export function ShortenLinks({ draft, onDraft }) {
  const { product } = useOrkosi();
  const [made, setMade] = useState([]);
  const [note, setNote] = useState('');
  const { run, busy } = useAct();
  const has = hasLinkToShorten(draft, made);
  const shorten = async () => {
    setNote('');
    const out = await run(async () => {
      try {
        return await shortenDraft(draft, async (text) =>
          itemOf(await api.post(`${SOCIAL}/links/shorten`, { text, product_slug: product.slug })),
        );
      } catch (err) {
        throw new Error(refusalWords(err), { cause: err });
      }
    });
    if (!out) return;
    if (out.links.length) {
      onDraft(out.apply);
      setMade((cur) => [...cur, ...out.links.map((l) => l.short_url)]);
    }
    setNote(shortenSummary(out));
  };
  return (
    <div className="sc-wait">
      <button type="button" className="btn btn-sm" disabled={!has || busy} onClick={shorten}>
        <Icon name={busy ? 'loader-circle' : 'link-2'} className={busy ? 'spin' : ''} /> Shorten links
      </button>
      <span role="status">
        {note ||
          (has
            ? 'Each link becomes a short one that counts its clicks. You see the count on the post.'
            : 'Add a link to the post to shorten it and count its clicks.')}
      </span>
    </div>
  );
}
