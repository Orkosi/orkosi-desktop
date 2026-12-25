import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Field, Load, Page, Panel, Toggle, useAct, useConfirm, useLoad } from '../../kit.jsx';

const path = '/white-label/settings';
export default function WhiteLabel() {
  const state = useLoad(() => api.get(path).then(itemOf), []);
  return (
    <Page narrow>
      <Load state={state}>{(answer) => <Form initial={answer} />}</Load>
    </Page>
  );
}

function Form({ initial }) {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const { catalogue } = initial;
  const [draft, set] = useState(initial.settings);
  const [logo, selectLogo] = useState(null);
  const update = (field, value) => set({ ...draft, [field]: value });
  const design = (field, value) => update('design', { ...draft.design, [field]: value });
  const [origins, setOrigins] = useState(draft.redirect_origins.join('\n'));
  const save = async () => {
    const { welcome_always, app_title, terms_url, privacy_url, design, texts } = draft;
    const body = {
      welcome_always,
      app_title: app_title || null,
      terms_url: terms_url || null,
      privacy_url: privacy_url || null,
      design,
      texts,
      redirect_origins: origins
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
    };
    const saved = await run(() => api.put(path, body).then(itemOf), 'Connect page saved.');
    if (saved) {
      set(saved.settings);
      setOrigins(saved.settings.redirect_origins.join('\n'));
    }
  };
  const upload = async () => {
    const out = await run(() => api.upload('/white-label/logo', [{ field: 'file', file: logo }]).then(itemOf), 'Logo saved.');
    if (out) {
      update('logo_url', out.settings.logo_url);
      selectLogo(null);
    }
  };
  const remove = async () => {
    if (
      !(await confirm({
        title: 'Remove the logo?',
        body: 'Your customers will see the page without your logo.',
        yes: 'Remove',
        danger: true,
      }))
    )
      return;
    if (await run(() => api.del('/white-label/logo'), 'Logo removed.')) update('logo_url', null);
  };
  return (
    <>
      {asking}
      <Panel title="Logo" hint="Changing the logo updates the hosted page immediately.">
        <div className="row">
          <input
            aria-label="Logo file"
            className="input"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => selectLogo(e.target.files[0])}
          />
          <button className="btn" disabled={!logo || busy} onClick={upload}>
            Upload logo
          </button>
          {draft.logo_url && (
            <button className="btn" disabled={busy} onClick={remove}>
              Remove logo
            </button>
          )}
        </div>
      </Panel>
      <Panel title="Hosted connection page">
        <div className="ok-stack">
          <Toggle checked={draft.welcome_always} onChange={(v) => update('welcome_always', v)} label="Always show the welcome page" />
          {[
            ['app_title', 'Product name'],
            ['terms_url', 'Terms URL'],
            ['privacy_url', 'Privacy URL'],
          ].map(([key, label]) => (
            <Field key={key} label={label}>
              <input className="input" value={draft[key] || ''} onChange={(e) => update(key, e.target.value)} />
            </Field>
          ))}
          <Field label="Allowed return addresses" hint="One origin per line">
            <textarea className="input" rows={3} value={origins} onChange={(e) => setOrigins(e.target.value)} />
          </Field>
        </div>
      </Panel>
      <Panel title="Appearance">
        <div className="ok-stack">
          {[
            ['accent', 'Accent colour'],
            ['button', 'Button colour'],
            ['radius', 'Corner radius'],
          ].map(([key, label]) => (
            <Field key={key} label={label}>
              <input
                className="input"
                type={key === 'radius' ? 'number' : 'text'}
                value={draft.design[key]}
                onChange={(e) => design(key, key === 'radius' ? Number(e.target.value) : e.target.value)}
              />
            </Field>
          ))}
          {[
            ['banner', 'Banner', catalogue.banners],
            ['button_text', 'Button text', catalogue.button_texts],
            ['background', 'Background', catalogue.backgrounds],
            ['icon_one', 'First icon', catalogue.icons],
            ['icon_two', 'Second icon', catalogue.icons],
          ].map(([key, label, options]) => (
            <Field key={key} label={label}>
              <select className="input select" value={draft.design[key]} onChange={(e) => design(key, e.target.value)}>
                {options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            </Field>
          ))}
        </div>
      </Panel>
      <Panel title="Page text">
        <div className="ok-stack">
          {catalogue.texts.map((t) => (
            <Field key={t.key} label={t.label}>
              <input
                className="input"
                maxLength={t.max}
                value={draft.texts[t.key] ?? ''}
                onChange={(e) => update('texts', { ...draft.texts, [t.key]: e.target.value })}
              />
            </Field>
          ))}
          <div>
            <button className="btn btn-primary" disabled={busy} onClick={save}>
              Save connect page
            </button>
          </div>
        </div>
      </Panel>
    </>
  );
}
