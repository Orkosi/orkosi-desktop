/**
 * _kit.jsx — the kit itself: logo, colours, typefaces, tagline and icon set, and what was drawn with it lately.
 *
 *   GET   /api/customer-apps/:app/brand                  the kit as it is
 *   PATCH /api/customer-apps/:app/brand                  only what was changed; logo files and cards are drawn again
 *   GET   /api/brand-options                             typefaces and icon sets on offer
 *   POST  /api/brand/logo                                { file_name, content_type, data_base64 } keeps a logo file
 *   GET   /api/customer-apps/:app/brand/logo-options     the uploaded logo and the one Orkosi drew
 *   POST  /api/customer-apps/:app/brand/logo-choice      { source } puts one of the two in use
 *   GET   /api/customer-apps/:app/brand/showcase         the latest picture, clip and ad made with the kit
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Columns, Field, Icon, Load, Panel, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { ADMIN_ONLY, LogoTile, PickCards, PickFile, Swatch, TypeSample, isHex, readFile, useCanEdit } from './_parts.jsx';

const SAVED = 'Saved. Your brand kit and social cards use it now.';

export function Kit({ base }) {
  const brand = useLoad(() => api.get(`${base}/brand`).then(itemOf), [base]);
  // (kept here: the form starts again from what was saved, and what comes next must still be said)
  const [saved, setSaved] = useState(false);
  return (
    <Load state={brand}>
      {(b) => (
        <>
          <Logo base={base} brand={b} onChanged={() => brand.reload(true)} />
          <KitForm
            key={JSON.stringify([b.colors, b.font, b.font_secondary, b.tagline, b.icon_library])}
            base={base}
            brand={b}
            saved={saved}
            onSaved={(next) => {
              brand.setData(next);
              setSaved(true);
            }}
          />
          <Showcase base={base} />
        </>
      )}
    </Load>
  );
}

function Logo({ base, brand, onChanged }) {
  const { product, toast, reloadProducts } = useOrkosi();
  const canEdit = useCanEdit();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const options = useLoad(() => api.get(`${base}/brand/logo-options`).then(itemOf), [base, brand.logo_url]);
  const changed = () => {
    onChanged();
    reloadProducts();
  };

  const upload = async (file) => {
    const yes = await confirm({
      title: 'Use this logo?',
      body: `${file.name} becomes the logo of ${product.name}. The logo files and social cards are drawn again, which takes a few seconds. Your site gets it with its next deploy.`,
      yes: 'Use it',
    });
    if (!yes) return;
    const out = await run(async () => {
      const kept = itemOf(await api.post('/brand/logo', { app_id: base.split('/').pop(), ...(await readFile(file)) }));
      return api.patch(`${base}/brand`, { logo_url: kept.url });
    }, SAVED);
    if (out) changed();
  };
  const choose = async (source) => {
    if (await run(() => api.post(`${base}/brand/logo-choice`, { source }), SAVED)) {
      options.reload(true);
      changed();
    }
  };
  const both = options.data?.generated?.available && options.data?.uploaded?.available;
  return (
    <Panel
      title="Logo"
      hint={canEdit ? 'PNG, SVG, JPEG or WebP, up to 5 MB.' : ADMIN_ONLY}
      actions={
        <PickFile
          label={busy ? 'Saving…' : brand.logo_url ? 'Change the logo' : 'Add a logo'}
          accept="image/png,image/svg+xml,image/jpeg,image/webp"
          max={5 * 1024 * 1024}
          disabled={busy || !canEdit}
          onFile={upload}
          onTooBig={() => toast('A logo can be up to 5 MB.')}
        />
      }
    >
      {asking}
      <div className="bk-logos">
        <span className="bk-logo-box">
          <LogoTile src={brand.logo_url} alt="The logo on white" />
          <span className="muted">On white</span>
        </span>
        <span className="bk-logo-box">
          <LogoTile src={brand.logo_url} alt="The logo on black" ground="dark" />
          <span className="muted">On black</span>
        </span>
        <span className="bk-logo-box">
          <LogoTile src={brand.logo_mark_url || brand.logo_url} alt="The mark" />
          <span className="muted">Mark</span>
        </span>
        <span className="bk-logo-box">
          <LogoTile src={brand.favicon_url} alt="The browser icon" />
          <span className="muted">Browser icon</span>
        </span>
      </div>
      {both && (
        <div className="ok-field">
          <span className="ok-field-label">Which logo is in use</span>
          <PickCards
            label="Which logo is in use"
            value={options.data.active}
            disabled={busy || !canEdit}
            onPick={(id) => id !== options.data.active && choose(id)}
            items={[
              { id: 'uploaded', label: 'The one you added', show: <LogoTile small src={options.data.uploaded.preview_url} alt="" /> },
              { id: 'generated', label: 'The one Orkosi drew', show: <LogoTile small src={options.data.generated.preview_url} alt="" /> },
            ].map((o) => ({ ...o, badge: options.data.active === o.id ? <Badge tone="ok">In use</Badge> : null }))}
          />
        </div>
      )}
    </Panel>
  );
}

const Colour = ({ label, value, onChange, disabled }) => (
  <Field label={label} error={value && !isHex(value) ? 'A colour is written as # and six letters or digits.' : ''}>
    <span className="bk-colour-row">
      <input
        type="color"
        value={isHex(value) ? value.toLowerCase() : '#000000'}
        disabled={disabled}
        aria-label={`Pick: ${label}`}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
      />
      <input
        className="input mono"
        value={value}
        maxLength={7}
        disabled={disabled}
        aria-label={label}
        onChange={(e) => onChange(e.target.value.trim())}
      />
    </span>
  </Field>
);

/** The choices of a kind, with the one in use kept in the list even when it is no longer on offer. */
function Pick({ list, value, onChange, disabled, none }) {
  const known = list.some((o) => o.value === value);
  return (
    <select className="input" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
      {(!value || none) && <option value="">{none || 'Not chosen yet'}</option>}
      {value && !known && <option value={value}>{value}</option>}
      {list.map((o) => (
        <option key={o.id} value={o.value}>
          {o.name}
        </option>
      ))}
    </select>
  );
}

function KitForm({ base, brand, saved, onSaved }) {
  const { product, go, reloadProducts } = useOrkosi();
  const canEdit = useCanEdit();
  const { run, busy } = useAct();
  const was = {
    primary_color: brand.colors?.primary || '',
    accent_color: brand.colors?.accent || '',
    font: brand.typography?.heading || brand.font || '',
    font_secondary: brand.typography?.body || brand.font_secondary || '',
    tagline: brand.tagline || '',
    icon_library: brand.icon_library || '',
  };
  const [form, setForm] = useState(was);
  const set = (patch) => setForm({ ...form, ...patch });
  const options = useLoad(() => api.get('/brand-options'), []);
  const of = (category) => listOf(options.data).filter((o) => o.category === category);
  const changes = Object.fromEntries(Object.entries(form).filter(([key, value]) => value !== was[key]));
  const bad = [form.primary_color, form.accent_color].some((c) => c && !isHex(c));

  const save = async (patch) => {
    const out = await run(() => api.patch(`${base}/brand`, patch), SAVED);
    if (!out) return;
    onSaved(itemOf(out));
    reloadProducts();
  };
  const proposed = brand.typography?.proposed;
  return (
    <>
      <Columns>
        <Panel title="Colours">
          <Colour label="Primary" value={form.primary_color} disabled={!canEdit} onChange={(primary_color) => set({ primary_color })} />
          <Colour label="Accent" value={form.accent_color} disabled={!canEdit} onChange={(accent_color) => set({ accent_color })} />
          <div className="bk-swatches">
            <Swatch label="Now" value={was.primary_color} />
            <Swatch value={was.accent_color} />
          </div>
        </Panel>
        <Panel title="Typefaces">
          <TypeSample heading={form.font} body={form.font_secondary} />
          <span className="muted bk-note">The sample is drawn in the typeface when this computer has it.</span>
          <div className="ok-form-row">
            <Field label="Headings">
              <Pick list={of('font_primary')} value={form.font} disabled={!canEdit} onChange={(font) => set({ font })} />
            </Field>
            <Field label="Text">
              <Pick
                list={of('font_secondary')}
                value={form.font_secondary}
                disabled={!canEdit}
                onChange={(font_secondary) => set({ font_secondary })}
              />
            </Field>
          </div>
          {proposed && (
            <div className="bk-bar">
              <span className="muted">
                Orkosi proposed {proposed.heading}
                {proposed.body && proposed.body !== proposed.heading ? ` and ${proposed.body}` : ''}
                {proposed.reason ? `: ${proposed.reason}` : '.'}
              </span>
              <button type="button" className="btn btn-sm" disabled={busy || !canEdit} onClick={() => save({ keep_proposed_fonts: true })}>
                Keep these
              </button>
            </div>
          )}
        </Panel>
      </Columns>
      <Panel title="Words and icons">
        <div className="ok-form-row">
          <Field label="Tagline" hint={`${form.tagline.length} of 200 letters`}>
            <input
              className="input"
              value={form.tagline}
              maxLength={200}
              disabled={!canEdit}
              onChange={(e) => set({ tagline: e.target.value })}
            />
          </Field>
          <Field label="Icon set of your site">
            <Pick
              list={of('icon_library')}
              value={form.icon_library}
              disabled={!canEdit}
              none="Orkosi chooses"
              onChange={(icon_library) => set({ icon_library })}
            />
          </Field>
        </div>
        <div className="bk-bar">
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !canEdit || bad || !Object.keys(changes).length}
            onClick={() => save(changes)}
          >
            {busy && <Icon name="loader-circle" className="spin" />} Save the brand
          </button>
          <span className="muted">{canEdit ? 'Logo files and social cards are drawn again, which takes a few seconds.' : ADMIN_ONLY}</span>
        </div>
        {saved && (
          <div className="bk-bar" role="status">
            <span className="muted">
              {product.name} gets the new logo and colours with its next deploy. Words already written on its pages do not change by
              themselves: ask for them in a task.
            </span>
            <button type="button" className="btn btn-sm" onClick={() => go('tasks', { new: true })}>
              New task
            </button>
          </div>
        )}
      </Panel>
    </>
  );
}

const MADE = [
  ['image', 'Latest picture', 'image-generation'],
  ['video', 'Latest clip', 'video-generation'],
  ['converts', 'Latest ad', 'brand-converts'],
];
/** What was drawn with the kit lately. A product with nothing drawn yet shows no panel: the pages to make it are in the bar. */
function Showcase({ base }) {
  const { go } = useOrkosi();
  const made = useLoad(() => api.get(`${base}/brand/showcase`).then(itemOf), [base]);
  const items = MADE.filter(([key]) => made.data?.[key]?.src).map(([key, label, page]) => ({
    id: page,
    label,
    picture: made.data[key].poster || made.data[key].src,
    hint: 'Make another',
  }));
  if (!items.length) return null;
  return (
    <Panel title="Made with your brand">
      <PickCards label="Made with your brand" items={items} onPick={(page) => go(page)} />
    </Panel>
  );
}
