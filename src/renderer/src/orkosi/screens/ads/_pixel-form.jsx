/**
 * _pixel-form.jsx — a pixel added or changed: the network, its id, the key or the ad account its conversions are
 * sent with, the website it sits on, and what it counts.
 *
 *   POST /api/marketing/tracking/pixels        PATCH /api/marketing/tracking/pixels/:id
 *   GET  /api/marketing/ads/accounts?product_slug      the accounts conversions can be sent through
 *   GET  /api/marketing/address?product_slug           the website's own address, already filled in
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Field, Modal, Toggle, useAct, useLoad } from '../../kit.jsx';
import { linesOf } from './_parts.jsx';
import { accountChoice, idFromAccount, mapToText, textToMap } from './_tracking-words.js';

export default function PixelForm({ pixel, platforms, network, onClose, onSaved }) {
  const { product } = useOrkosi();
  const meta = pixel?.metadata || {};
  const [form, setForm] = useState({
    platform: pixel?.platform || network || 'meta',
    pixel_id: pixel?.pixel_id || '',
    name: pixel?.name || '',
    token: '',
    account: meta.ad_account_id ? String(meta.ad_account_id) : '',
    site: pixel ? pixel.site_url || '' : null, // (null: nothing typed yet, the website's own address stands)
    extra: (meta.extra_origins || []).join('\n'),
    test: pixel?.test_event_code || '',
    map: mapToText(meta.event_map),
    views: pixel?.auto_page_view !== false,
    matching: pixel?.advanced_matching !== false,
    payments: meta.payment_conversions === true,
    enabled: pixel?.enabled !== false,
  });
  const { run, busy } = useAct();
  const accounts = useLoad(() => api.get('/marketing/ads/accounts', { product_slug: product.slug }), [product.slug]);
  const address = useLoad(() => api.get('/marketing/address', { product_slug: product.slug }), [product.slug], { skip: Boolean(pixel) });
  const put = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const flip = (key) => (on) => setForm({ ...form, [key]: on });

  const platform = platforms.find((p) => p.id === form.platform);
  const choice = accountChoice(platform);
  const usable = listOf(accounts.data).filter((a) => a.provider === platform?.network && a.source !== 'platform');
  const fixed = idFromAccount(
    platform,
    usable.find((a) => String(a.id) === form.account),
  );
  const id = fixed || form.pixel_id.trim();
  const site = form.site ?? address.data?.address?.url ?? '';
  const ready = id.length >= 4 && (choice !== 'required' || form.account);

  const save = async () => {
    const body = {
      pixel_id: id,
      name: form.name.trim() || null,
      site_url: site.trim() || null,
      extra_origins: linesOf(form.extra),
      test_event_code: form.test.trim() || null,
      auto_page_view: form.views,
      advanced_matching: form.matching,
      payment_conversions: form.payments,
    };
    if (form.token.trim()) body.access_token = form.token.trim();
    if (choice !== 'none' && (form.account || pixel)) body.ad_account_id = form.account ? Number(form.account) : null;
    if (platform?.event_map) body.event_map = textToMap(form.map);
    const send = pixel
      ? () => api.patch(`/marketing/tracking/pixels/${pixel.id}`, { ...body, enabled: form.enabled })
      : () => api.post('/marketing/tracking/pixels', { platform: form.platform, product_slug: product.slug, ...body });
    const out = await run(send, pixel ? 'Saved.' : 'The pixel is added. Install it next.');
    if (!out) return;
    onSaved(out);
    onClose();
  };
  return (
    <Modal title={pixel ? 'Change the pixel' : 'Add a pixel'} onClose={onClose} onSubmit={save} busy={busy} disabled={!ready} wide>
      <div className="ok-form-row">
        <Field label="Network">
          <select
            className="input select"
            value={form.platform}
            disabled={Boolean(pixel)}
            onChange={(e) => setForm({ ...form, platform: e.target.value, account: '' })}
          >
            {platforms.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Name">
          <input className="input" value={form.name} onChange={put('name')} placeholder="Harbor website" />
        </Field>
      </div>
      {choice !== 'none' && (
        <Field
          label="Ad account"
          hint={
            usable.length
              ? choice === 'required'
                ? 'Conversions are sent through it.'
                : 'Conversions are sent through it, or with the token below.'
              : 'None is connected yet. Connect one under Ads, Ad accounts.'
          }
        >
          <select className="input select" value={form.account} onChange={put('account')} disabled={!usable.length}>
            <option value="">{usable.length ? 'Choose one' : 'None yet'}</option>
            {usable.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label={platform?.id_label || 'Pixel id'} hint={platform?.id_hint}>
        <input className="input" value={id} disabled={Boolean(fixed)} onChange={put('pixel_id')} />
      </Field>
      {platform?.token_label && (
        <Field
          label={platform.token_label}
          hint={pixel?.has_access_token ? 'One is kept. Leave this empty to keep it.' : platform.token_hint}
        >
          <input className="input" type="password" autoComplete="off" value={form.token} onChange={put('token')} />
        </Field>
      )}
      {platform?.event_map && (
        <Field
          label={`${platform.event_map.label} of each event`}
          hint={`One per line, like "Purchase = 123456". ${platform.event_map.hint}`}
        >
          <textarea className="input" rows={3} value={form.map} onChange={put('map')} />
        </Field>
      )}
      <div className="ok-form-row">
        <Field label="Website">
          <input className="input" value={site} placeholder="https://" onChange={put('site')} />
        </Field>
        <Field label="Other addresses it runs on" hint="One per line.">
          <textarea className="input" rows={1} value={form.extra} onChange={put('extra')} />
        </Field>
        {platform?.test_code_label && (
          <Field label={platform.test_code_label} hint="Only to try it out.">
            <input className="input" value={form.test} onChange={put('test')} />
          </Field>
        )}
      </div>
      <Toggle checked={form.views} label="Count each page a visitor opens" onChange={flip('views')} />
      <Toggle
        checked={form.matching}
        label="Match conversions to people"
        hint="Emails and phone numbers are scrambled before they leave."
        onChange={flip('matching')}
      />
      <Toggle
        checked={form.payments}
        label="Count payments as purchases"
        hint="Leave it off if your website already sends a Purchase."
        onChange={flip('payments')}
      />
      {pixel && <Toggle checked={form.enabled} label="Switched on" onChange={flip('enabled')} />}
    </Modal>
  );
}
