/**
 * _audience-form.jsx — a new audience at Meta: who is in it, from what the workspace has (its pixels, its Page and
 * Instagram account, its subscribed contacts, an audience to look like). What cannot be made yet says what is missing.
 *
 *   GET  /api/marketing/ads/accounts/:id/audience-sources
 *   POST /api/marketing/ads/accounts/:id/audiences-made     `{ kind, name, …the fields of the kind }`
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Field, Load, Modal, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';

const KINDS = [
  ['website', 'People who visited your website'],
  ['engagement', 'People who follow or wrote to your Page or Instagram'],
  ['customer_list', 'Your subscribed email contacts'],
  ['lookalike', 'People similar to an audience you have'],
];
const MISSING = {
  website: 'Add your Meta pixel under Pixel & tracking first. It is what sees the visitors of your website.',
  engagement: 'Connect your Facebook Page or your Instagram account under Social first.',
  customer_list: 'There are no subscribed contacts yet. Add contacts under Email first.',
  lookalike: 'Make one of the other audiences first. Meta needs an audience to find similar people.',
};

/** An event's code word as words: `ig_user_messaged_business` → User messaged business; AddToCart → Add to cart. */
const eventWords = (id) =>
  fmt.words(
    String(id || '')
      .replace(/^(page|ig)_/, '')
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .toLowerCase(),
  );

/** Who is in an audience, as one sentence. */
export function describe(a) {
  const r = a.recipe || {};
  if (a.kind === 'website') return `People who visited your website in the last ${r.days} days`;
  if (a.kind === 'engagement')
    return `People of ${r.source === 'instagram' ? 'your Instagram account' : 'your Facebook Page'}: ${eventWords(r.event).toLowerCase()}`;
  if (a.kind === 'customer_list') return 'Your subscribed email contacts';
  return `People similar to ${r.origin_name || 'another audience'}, the closest ${r.percent}%`;
}

export default function NewAudience({ account, onClose, onMade }) {
  const { product } = useOrkosi();
  const base = `/marketing/ads/accounts/${account.id}`;
  const read = useLoad(() => api.get(`${base}/audience-sources`), [account.id]);
  const s = itemOf(read.data) || {};
  const [form, setForm] = useState({
    kind: 'website',
    name: '',
    pixel: '',
    match: 'all',
    text: '',
    where: '',
    event: '',
    days: '30',
    origin: '',
    percent: '1',
    country: '',
  });
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const put = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const places = [
    ...(s.pages || []).map((p) => ({ key: `page:${p.id}`, source: 'page', id: String(p.id), label: `Facebook Page: ${p.name}` })),
    ...(s.instagram || []).map((p) => ({ key: `instagram:${p.id}`, source: 'instagram', id: String(p.id), label: `Instagram: ${p.name}` })),
  ];
  const place = places.find((p) => p.key === form.where) || places[0];
  const events = (place?.source === 'instagram' ? s.engagement?.instagram_events : s.engagement?.page_events) || [];
  const has = {
    website: s.pixels?.length > 0,
    engagement: places.length > 0,
    customer_list: Number(s.contacts?.subscribed) > 0,
    lookalike: s.audiences?.length > 0,
  };
  const needsCountry = form.kind === 'lookalike' && s.lookalike?.needs_country;
  const ready =
    has[form.kind] &&
    form.name.trim() &&
    (form.kind !== 'website' || form.match !== 'url' || form.text.trim()) &&
    (!needsCountry || /^[a-z]{2}$/i.test(form.country.trim()));

  const make = async () => {
    const body = { kind: form.kind, name: form.name.trim(), product_slug: product.slug };
    if (form.kind === 'website') {
      Object.assign(body, { pixel_id: Number(form.pixel || s.pixels[0].id), days: Number(form.days), match: form.match });
      if (form.match === 'url') body.value = form.text.trim();
    }
    if (form.kind === 'engagement')
      Object.assign(body, { source: place.source, source_id: place.id, event: form.event || events[0], days: Number(form.days) });
    if (form.kind === 'lookalike') {
      Object.assign(body, { source_external_id: String(form.origin || s.audiences[0].external_id), percent: Number(form.percent) });
      if (needsCountry) body.country = form.country.trim().toUpperCase();
    }
    if (form.kind === 'customer_list') {
      const what = `${fmt.num(s.contacts.would_send ?? s.contacts.subscribed)} contacts are sent to Meta in scrambled form, so it can find them among its people. Do it only if they agreed to ads.`;
      if (!(await confirm({ title: 'Send your contacts to Meta?', body: what, yes: 'Send them' }))) return;
    }
    if (!(await run(() => api.post(`${base}/audiences-made`, body), 'The audience is being made.'))) return;
    onMade();
    onClose();
  };
  if (asking) return asking;
  const pick = (key, label, list) => (
    <Field label={label}>
      <select className="input select" value={form[key] || list[0]?.[0] || ''} onChange={put(key)}>
        {list.map(([id, words]) => (
          <option key={id} value={id}>
            {words}
          </option>
        ))}
      </select>
    </Field>
  );
  const days = pick(
    'days',
    'In the last',
    [7, 30, 60, 90, 180].map((d) => [String(d), `${d} days`]),
  );
  return (
    <Modal
      title="New audience"
      hint={`Made at Meta, on ${account.name}.`}
      onClose={onClose}
      onSubmit={make}
      yes="Make it"
      busy={busy}
      disabled={!ready}
    >
      <Load state={read}>
        {() => (
          <>
            {pick('kind', 'Who is in it', KINDS)}
            {!has[form.kind] ? (
              <p className="muted">{MISSING[form.kind]}</p>
            ) : (
              <>
                <Field label="Name">
                  <input className="input" value={form.name} maxLength={200} onChange={put('name')} placeholder="Visitors, 30 days" />
                </Field>
                {form.kind === 'website' && (
                  <>
                    {pick(
                      'pixel',
                      'Pixel',
                      s.pixels.map((p) => [String(p.id), p.name]),
                    )}
                    {pick('match', 'Which visitors', [
                      ['all', 'Everyone'],
                      ['url', 'Those who opened a page'],
                    ])}
                    {form.match === 'url' && (
                      <Field label="Part of its address">
                        <input className="input" value={form.text} placeholder="/menu" onChange={put('text')} />
                      </Field>
                    )}
                    {days}
                  </>
                )}
                {form.kind === 'engagement' && (
                  <>
                    {pick(
                      'where',
                      'Where',
                      places.map((p) => [p.key, p.label]),
                    )}
                    {pick(
                      'event',
                      'What they did',
                      events.map((e) => [e, eventWords(e)]),
                    )}
                    {days}
                  </>
                )}
                {form.kind === 'lookalike' && (
                  <>
                    {pick(
                      'origin',
                      'Similar to',
                      s.audiences.map((a) => [String(a.external_id), a.name]),
                    )}
                    <Field label="How similar" hint="1% is the closest. More reaches more people, less alike.">
                      <input
                        className="input"
                        type="number"
                        min={1}
                        max={s.lookalike?.max_percent || 10}
                        value={form.percent}
                        onChange={put('percent')}
                      />
                    </Field>
                    {needsCountry && (
                      <Field label="Country" hint="Two letters, like PT.">
                        <input className="input" maxLength={2} value={form.country} onChange={put('country')} />
                      </Field>
                    )}
                  </>
                )}
              </>
            )}
          </>
        )}
      </Load>
    </Modal>
  );
}
