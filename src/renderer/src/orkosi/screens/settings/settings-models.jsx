/**
 * Settings › Models: which AI model does which kind of work, for the organization or for one product, the keys of the
 * person's own provider, and building tasks with a coding tool of their own. Every write answers the whole page.
 * Routes: GET /settings/models, GET /settings/models/preview, PUT /settings/models/preferences/default,
 * PUT /settings/models/preferences/:useCase, PUT /settings/models/setup; the keys' and the coding tool's routes are
 * named in _model-keys.jsx and _own-tool.jsx.
 */
import { useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Load, Modal, Page, Panel, Toggle, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Keys } from './_model-keys.jsx';
import { changesBetween, choiceBody, choiceOptions, choiceValue, presetName, runsOnWords } from './_models.js';
import { OwnTool } from './_own-tool.jsx';
import { Note, Pick, Setting, plural } from './_parts.jsx';

export default function Models() {
  const { product } = useOrkosi();
  const query = product ? { product: product.slug } : {};
  const state = useLoad(() => api.get('/settings/models', query).then(itemOf), [product?.slug]);
  const { run, busy } = useAct();
  /** Every write answers the page as it is now. */
  const write = async (ask, words) => {
    const out = await run(ask, words);
    if (out === undefined) return false;
    const doc = itemOf(out);
    if (doc?.use_cases) state.setData(doc);
    else state.reload(true);
    return true;
  };
  return (
    <Page narrow>
      <Load state={state}>
        {(doc) => (
          <>
            {product && <Scope doc={doc} product={product} query={query} write={write} busy={busy} />}
            <Default doc={doc} query={query} write={write} busy={busy} />
            <Work doc={doc} query={query} write={write} busy={busy} />
            <Keys doc={doc} query={query} write={write} busy={busy} />
          </>
        )}
      </Load>
      {product && <OwnTool product={product} />}
    </Page>
  );
}

function Scope({ doc, product, query, write, busy }) {
  const [confirm, asking] = useConfirm();
  const own = Boolean(doc.scope?.own);
  const setOwn = async (on) => {
    const yes =
      on ||
      (await confirm({
        title: "Back to the organization's models?",
        body: `${product.name}'s own choices are removed and it follows the organization's models again. Its tasks already created keep the model they ran on.`,
        yes: "Use the organization's models",
      }));
    if (yes)
      write(
        () => api.put('/settings/models/setup', { own: on }, query),
        on ? `${product.name} has its own models now.` : `${product.name} follows the organization again.`,
      );
  };
  return (
    <Panel>
      {asking}
      <Setting
        label={own ? `${product.name} has its own models` : `${product.name} follows the organization`}
        hint={
          own
            ? 'What you change here is for this product only.'
            : 'What you change here is for every product that follows the organization.'
        }
      >
        <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setOwn(!own)}>
          {own ? "Back to the organization's models" : 'Give this product its own models'}
        </button>
      </Setting>
    </Panel>
  );
}

function Default({ doc, query, write, busy }) {
  const [asked, setAsked] = useState(null); // the preset pressed
  const now = doc.default?.preset;
  return (
    <Panel title="Default" hint="Used for every kind of work that has no choice of its own.">
      <div className="st-picks" role="group" aria-label="Default">
        {(doc.presets || []).map((p) => (
          <button
            key={p.id}
            type="button"
            className={`st-pick${p.id === now ? ' is-on' : ''}`}
            aria-pressed={p.id === now}
            disabled={busy}
            onClick={() => p.id !== now && setAsked(p)}
          >
            <strong>{p.label}</strong>
            <span className="muted">{p.description}</span>
          </button>
        ))}
      </div>
      {asked && <ChangeDefault doc={doc} preset={asked} query={query} write={write} busy={busy} onClose={() => setAsked(null)} />}
    </Panel>
  );
}

function ChangeDefault({ doc, preset, query, write, busy, onClose }) {
  const [everything, setEverything] = useState(false);
  const own = (doc.use_cases || []).filter((u) => !u.fixed && choiceValue(u.choice) !== 'follow');
  const state = useLoad(
    () => api.get('/settings/models/preview', { ...query, preset: preset.id, everything: everything || undefined }).then(itemOf),
    [preset.id, everything],
  );
  const save = async () => {
    const body = everything ? { preset: preset.id, everything: true } : { preset: preset.id };
    if (await write(() => api.put('/settings/models/preferences/default', body, query), `The default is ${preset.label} now.`)) onClose();
  };
  return (
    <Modal
      title={`Change the default to ${preset.label}?`}
      hint={preset.description}
      yes={`Change to ${preset.label}`}
      busy={busy}
      disabled={!state.data}
      onSubmit={save}
      onClose={onClose}
    >
      <Load state={state}>
        {(next) => {
          const rows = changesBetween(doc, next);
          if (!rows.length) return <p className="muted">No kind of work changes its model today.</p>;
          return (
            <ul className="st-list">
              {rows.map((r) => (
                <li key={r.id}>
                  <div>
                    <strong>{r.label}</strong>
                    <div className="muted">Now: {r.from}</div>
                    <div>Then: {r.to}</div>
                  </div>
                </li>
              ))}
            </ul>
          );
        }}
      </Load>
      {own.length > 0 && (
        <Toggle
          checked={everything}
          onChange={setEverything}
          label={`Also change the ${plural(own.length, 'kind')} of work that ${own.length === 1 ? 'has' : 'have'} a choice of ${own.length === 1 ? 'its' : 'their'} own`}
        />
      )}
    </Modal>
  );
}

function Work({ doc, query, write, busy }) {
  const { go } = useOrkosi();
  const locked = !doc.plan?.all_models_included;
  const choose = (use, value) =>
    write(() => api.put(`/settings/models/preferences/${seg(use.id)}`, choiceBody(value), query), `${use.label} is saved.`);
  return (
    <Panel
      title="By kind of work"
      hint={`Each one follows the default (${presetName(doc, doc.default?.preset)}) until you choose.`}
      actions={
        locked && (
          <button type="button" className="btn btn-sm" onClick={() => go('plan')}>
            See the plans
          </button>
        )
      }
    >
      {(doc.use_cases || []).map((use) => (
        <Setting key={use.id} label={use.label} hint={`${use.description} ${runsOnWords(use)}${use.own_key ? ', on your own key' : ''}.`}>
          {use.fixed ? (
            <span className="muted">Always this one</span>
          ) : (
            <Pick
              value={choiceValue(use.choice)}
              options={choiceOptions(doc, use)}
              label={use.label}
              disabled={busy}
              onChange={(v) => choose(use, v)}
            />
          )}
        </Setting>
      ))}
      {(doc.use_cases || [])
        .filter((u) => u.stale_model)
        .map((u) => (
          <Note key={u.id} tone="warn" title={`${u.label}: the model you chose is no longer offered.`}>
            {runsOnWords(u)} until you choose another.
          </Note>
        ))}
    </Panel>
  );
}
