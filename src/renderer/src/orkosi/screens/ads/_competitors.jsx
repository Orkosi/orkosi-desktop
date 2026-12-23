/**
 * _competitors.jsx — the Competitors tab of Ads: a search of the public ad libraries, the board of ads kept from
 * it, the advertisers followed, and what their ads have in common (a paid reading).
 *
 *   GET /api/marketing/ads/competitors/status?product    the libraries, countries, and the searches left this hour
 *   GET /api/marketing/ads/competitors/search?product&source&q&page_ids&country&status&after
 *   GET|POST /api/marketing/ads/competitors/saved        PATCH `{ note }` | DELETE …/saved/:id
 *   GET|POST /api/marketing/ads/competitors/pages        DELETE …/pages/:id
 *   GET|POST /api/marketing/ads/competitors/hooks        the price and the last reading; POST reads anew (spends)
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Field, Icon, Load, Modal, Out, Panel, Rows, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { RowButton, costWords, count } from './_parts.jsx';

const base = '/marketing/ads/competitors';

/** One ad of a library: its words, when it ran and where. A library gives no picture. */
function AdCard({ ad, children }) {
  const from = ad.started_at ? `Since ${fmt.date(ad.started_at)}` : '';
  const until = ad.active === false && ad.stopped_at ? `until ${fmt.date(ad.stopped_at)}` : '';
  return (
    <article className="ad-found">
      <header className="ad-inline">
        <strong>{ad.page_name || 'An advertiser'}</strong>
        {ad.active && <Badge tone="ok">Running</Badge>}
        <span className="muted">{[from, until].filter(Boolean).join(' ')}</span>
      </header>
      {ad.titles?.[0] && <strong>{ad.titles[0]}</strong>}
      <p className="ad-clamp is-long">{ad.bodies?.[0] || ad.topic || 'The library gives no words for this ad.'}</p>
      {ad.note && <p className="ad-note">{ad.note}</p>}
      <footer className="ad-inline">
        {ad.platforms?.length > 0 && <span className="muted">{ad.platforms.map(fmt.words).join(', ')}</span>}
        {ad.reach > 0 && <span className="muted">Seen by {count(ad.reach)}</span>}
        {ad.url && <Out href={ad.url}>See it</Out>}
        {children}
      </footer>
    </article>
  );
}

function Search({ status, follow, onKept, onFollowed }) {
  const { product } = useOrkosi();
  const sources = status.sources || [];
  const [form, setForm] = useState({
    source: sources.find((s) => s.connected)?.source || 'meta',
    q: '',
    country: status.default_country || '',
    status: 'ACTIVE',
  });
  const [found, setFound] = useState(null); // { ads, next, ask }
  const { run, busy } = useAct();
  const source = sources.find((s) => s.source === form.source);
  const put = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const look = async (query, before = []) => {
    const out = await run(() => api.get(`${base}/search`, { product: product.slug, ...query }));
    if (out) setFound({ ads: [...before, ...listOf(out)], next: out.page?.next_cursor || null, ask: query });
  };
  const mark = (ad, change) =>
    setFound({ ...found, ads: found.ads.map((a) => (a.library_id === ad.library_id ? { ...a, ...change } : a)) });
  const keep = async (ad) => {
    const out = await run(
      () => api.post(`${base}/saved`, { product: product.slug, ad: { ...ad, source: form.source } }),
      'Kept on your board.',
    );
    if (!out) return;
    mark(ad, { saved_id: itemOf(out).id });
    onKept();
  };
  const followIt = async (ad) => {
    const body = {
      product: product.slug,
      source: form.source,
      page_id: ad.page_id,
      page_name: ad.page_name,
      countries: ad.countries || [],
    };
    const out = await run(() => api.post(`${base}/pages`, body), `${ad.page_name} is followed.`);
    if (!out) return;
    mark(ad, { followed_id: itemOf(out).id });
    onFollowed();
  };
  return (
    <Panel
      title="Search the ad libraries"
      hint={
        status.searches ? `Free. ${count(status.searches.left)} of ${count(status.searches.per_hour)} searches left this hour.` : 'Free.'
      }
    >
      <form
        className="ad-search"
        onSubmit={(e) => {
          e.preventDefault();
          look({ source: form.source, q: form.q.trim(), country: form.country, status: form.status });
        }}
      >
        <Field label="Words in the ad">
          <input className="input" value={form.q} onChange={put('q')} placeholder="brunch" />
        </Field>
        <Field label="Library">
          <select className="input select" value={form.source} onChange={put('source')}>
            {sources.map((s) => (
              <option key={s.source} value={s.source} disabled={!s.connected}>
                {s.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Shown in">
          <select className="input select" value={form.country} onChange={put('country')}>
            {(status.countries || []).map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Which">
          <select className="input select" value={form.status} onChange={put('status')}>
            <option value="ACTIVE">Running now</option>
            <option value="ALL">All</option>
          </select>
        </Field>
        <button type="submit" className="btn btn-primary" disabled={busy || !form.q.trim() || !source?.connected}>
          <Icon name={busy ? 'loader-circle' : 'search'} className={busy ? 'spin' : ''} /> Search
        </button>
      </form>
      {source && !source.connected && <p className="muted">{source.why}</p>}
      {follow.length > 0 && (
        <div className="ad-inline">
          <span className="muted">Followed:</span>
          {follow.map((p) => (
            <button
              key={p.id}
              type="button"
              className="btn btn-sm"
              disabled={busy}
              onClick={() => look({ source: p.source, page_ids: p.page_id, country: p.countries?.[0] || form.country, status: 'ACTIVE' })}
            >
              {p.page_name}
            </button>
          ))}
        </div>
      )}
      {found &&
        (found.ads.length ? (
          <div className="ad-board">
            {found.ads.map((ad) => (
              <AdCard key={ad.library_id} ad={ad}>
                <button type="button" className="btn btn-sm" disabled={busy || Boolean(ad.saved_id)} onClick={() => keep(ad)}>
                  {ad.saved_id ? 'Kept' : 'Keep'}
                </button>
                {ad.page_id && (
                  <button type="button" className="btn btn-sm" disabled={busy || Boolean(ad.followed_id)} onClick={() => followIt(ad)}>
                    {ad.followed_id ? 'Followed' : 'Follow'}
                  </button>
                )}
              </AdCard>
            ))}
          </div>
        ) : (
          <p className="muted">No ad was found.</p>
        ))}
      {found?.next && (
        <div>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => look({ ...found.ask, after: found.next }, found.ads)}>
            More
          </button>
        </div>
      )}
    </Panel>
  );
}

const PARTS = [
  ['opening_patterns', 'How the ads open'],
  ['angles', 'Angles'],
  ['offers', 'Offers'],
  ['calls_to_action', 'Calls to action'],
];

/** What the ads kept and followed have in common, read by Orkosi when asked. */
function Research({ slug, turn }) {
  const read = useLoad(() => api.get(`${base}/hooks`, { product: slug }), [slug, turn]);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const h = itemOf(read.data);
  const latest = h?.latest;
  const start = async () => {
    const body = `Orkosi reads up to ${h.max_ads} ads you kept or whose advertiser you follow, and says what they do alike. ${costWords(h.price_cents ?? null)}`;
    if (!(await confirm({ title: 'Read their ads?', body, yes: 'Read them' }))) return;
    if (await run(() => api.post(`${base}/hooks`, { product: slug }), 'Read.')) read.reload(true);
  };
  return (
    <Panel
      title="What their ads do alike"
      hint={latest ? `Read ${fmt.ago(latest.created_at)} from ${count(latest.ads_read)} ads.` : undefined}
      actions={
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={busy || !h?.enough_ads || h?.affordable === false}
          onClick={start}
        >
          <Icon name="sparkles" /> Read their ads{h?.price_cents ? ` (${fmt.money(h.price_cents)})` : ''}
        </button>
      }
    >
      {asking}
      <Load state={read}>
        {() =>
          latest ? (
            <div className="ok-stack">
              {PARTS.filter(([key]) => latest.summary?.[key]?.length).map(([key, title]) => (
                <div key={key}>
                  <strong>{title}</strong>
                  <ul className="ad-notes">
                    {latest.summary[key].map((x) => (
                      <li key={x.name}>
                        <strong>{x.name}</strong> {x.what} {x.quote && <span className="muted">“{x.quote}”</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              {latest.summary?.ideas?.length > 0 && (
                <div>
                  <strong>Ideas to try</strong>
                  <ul className="ad-notes">
                    {latest.summary.ideas.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <p className="muted">
              {h.enough_ads
                ? 'Nothing was read yet.'
                : `Keep at least ${h.min_ads} ads, or follow an advertiser, and Orkosi can say what they do alike.`}
            </p>
          )
        }
      </Load>
    </Panel>
  );
}

function Note({ ad, onClose, onSaved }) {
  const [note, setNote] = useState(ad.note || '');
  const { run, busy } = useAct();
  const save = async () => {
    if (!(await run(() => api.patch(`${base}/saved/${ad.id}`, { note: note.trim() }), 'Saved.'))) return;
    onSaved();
    onClose();
  };
  return (
    <Modal title={`Note on ${ad.page_name || 'this ad'}`} onClose={onClose} onSubmit={save} busy={busy}>
      <Field label="Note">
        <textarea className="input" rows={4} autoFocus maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </Modal>
  );
}

export default function CompetitorsTab() {
  const { product } = useOrkosi();
  const slug = product.slug;
  const [note, setNote] = useState(null);
  const [turn, setTurn] = useState(0); // (the reading's terms change with what is kept and followed)
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const status = useLoad(() => api.get(`${base}/status`, { product: slug }), [slug]);
  const saved = useLoad(() => api.get(`${base}/saved`, { product: slug, limit: 50 }), [slug]);
  const pages = useLoad(() => api.get(`${base}/pages`, { product: slug }), [slug]);
  const changed = (what) => () => {
    what.reload(true);
    setTurn((n) => n + 1);
  };
  const drop = async (ad) => {
    if (!(await confirm({ title: 'Take it off the board?', body: 'Your note goes with it.', yes: 'Take it off', danger: true }))) return;
    if (await run(() => api.del(`${base}/saved/${ad.id}`), 'Taken off the board.')) changed(saved)();
  };
  const unfollow = async (p) => {
    if (await run(() => api.del(`${base}/pages/${p.id}`), `${p.page_name} is no longer followed.`)) changed(pages)();
  };
  return (
    <div className="ok-stack">
      {asking}
      {note && <Note ad={note} onClose={() => setNote(null)} onSaved={() => saved.reload(true)} />}
      <Load state={status}>
        {(body) => <Search status={itemOf(body)} follow={listOf(pages.data)} onKept={changed(saved)} onFollowed={changed(pages)} />}
      </Load>
      <Panel title="Your board" hint="The ads you kept.">
        <Load
          state={saved}
          isEmpty={(b) => !listOf(b).length}
          empty={
            <Empty icon="bookmark" title="Nothing kept yet">
              Search for what competitors say, and keep the ads worth learning from.
            </Empty>
          }
        >
          {(body) => (
            <div className="ad-board">
              {listOf(body).map((ad) => (
                <AdCard key={ad.id} ad={ad}>
                  <RowButton icon="pencil" label="Write a note" onClick={() => setNote(ad)} />
                  <RowButton icon="trash-2" label="Take it off the board" disabled={busy} onClick={() => drop(ad)} />
                </AdCard>
              ))}
            </div>
          )}
        </Load>
      </Panel>
      {listOf(pages.data).length > 0 && (
        <Panel title="Advertisers you follow" flush>
          <Rows
            items={listOf(pages.data).map((p) => ({
              id: p.id,
              title: p.page_name,
              sub: `Since ${fmt.date(p.followed_at)}`,
              icon: 'eye',
              right: (
                <button type="button" className="btn btn-sm" disabled={busy} onClick={() => unfollow(p)}>
                  Stop following
                </button>
              ),
            }))}
          />
        </Panel>
      )}
      <Research slug={slug} turn={turn} />
    </div>
  );
}
