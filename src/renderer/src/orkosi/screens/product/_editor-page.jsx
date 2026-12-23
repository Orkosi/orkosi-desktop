/**
 * _editor-page.jsx — the page of the product without touching code: the layout and the picture of its first view, its
 * ready-made sections, and the words on it. Pointing at a part of the running page is the one thing left to the
 * website's editor.
 *
 *   GET  /api/customer-apps/:app/editor/landing-design?branch=…     { supported, options, design, writable }
 *   PUT  /api/customer-apps/:app/editor/landing-design              { hero, sections, branch }: only what changed
 *   GET  /api/customer-apps/:app/editor/search?q=…                  where the words are
 *   POST /api/customer-apps/:app/visual-edit                        { old, new, branch, path }: one text, one version
 */
import { useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { Empty, Field, Icon, InBrowser, Load, Panel, Rows, Toggle, useAct, useLoad } from '../../kit.jsx';
import { appPath } from './_parts.jsx';

function Choices({ title, hint, list, value, onPick, disabled }) {
  // (one choice is no choice)
  if (!list || list.length < 2) return null;
  return (
    <div className="ok-stack" role="radiogroup" aria-label={title}>
      <div>
        <strong>{title}</strong>
        <p className="muted">{hint}</p>
      </div>
      <div className="pd-choices">
        {list.map((c) => (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={value === c.id}
            className={`pd-choice ${value === c.id ? 'is-on' : ''}`}
            disabled={disabled}
            onClick={() => onPick(c.id)}
          >
            <Icon name={value === c.id ? 'circle-check' : 'circle'} />
            <span>
              <strong>{c.label}</strong>
              {c.description && <span className="muted">{c.description}</span>}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Design({ app, branch, data, writable, onSaved }) {
  const was = data.design;
  const [hero, setHero] = useState(was.hero);
  const [sections, setSections] = useState(was.sections || {});
  const { run, busy } = useAct();
  const options = data.options;
  // only what differs is sent: somebody else may have changed the rest meanwhile
  const patch = {};
  for (const key of ['layout', 'visual']) if (hero[key] !== was.hero[key]) patch.hero = { ...patch.hero, [key]: hero[key] };
  for (const [id, on] of Object.entries(sections)) if (on !== was.sections?.[id]) patch.sections = { ...patch.sections, [id]: on };
  const touched = Object.keys(patch).length > 0;
  const off = !writable || data.writable === false || busy;
  const save = async () => {
    const out = await run(() => api.put(`${appPath(app)}/editor/landing-design`, { ...patch, branch }).then(itemOf), 'The page is saved.');
    if (out) onSaved(out);
  };
  return (
    <Panel
      title="Page design"
      hint="The first view of your landing page and its ready-made sections."
      actions={
        <button type="button" className="btn btn-sm btn-primary" disabled={off || !touched} onClick={save}>
          {busy ? 'Saving…' : 'Save design'}
        </button>
      }
    >
      <div className="ok-stack">
        <Choices
          title="Layout of the first view"
          hint="Where the headline and the picture sit when the page opens."
          list={options.layouts}
          value={hero.layout}
          disabled={off}
          onPick={(layout) => setHero({ ...hero, layout })}
        />
        <Choices
          title="Picture"
          hint="Drawn in your brand's colours. It stays still for visitors who ask for less motion."
          list={options.visuals}
          value={hero.visual}
          disabled={off}
          onPick={(visual) => setHero({ ...hero, visual })}
        />
        {options.sections?.length > 0 && (
          <div className="ok-stack">
            <strong>Ready-made sections</strong>
            {options.sections.map((s) => (
              <Toggle
                key={s.id}
                label={s.label}
                hint={s.description}
                checked={sections[s.id] === true}
                disabled={off}
                onChange={(on) => setSections({ ...sections, [s.id]: on })}
              />
            ))}
          </div>
        )}
      </div>
    </Panel>
  );
}

/** Words that are on the page now, and the words that take their place. */
function Texts({ app, branch, writable, onChanged }) {
  const [old, setOld] = useState('');
  const [next, setNext] = useState('');
  const [places, setPlaces] = useState(null);
  const [path, setPath] = useState('');
  const { run, busy } = useAct();
  const was = old.trim();
  const look = async () => {
    const out = await run(() => api.get(`${appPath(app)}/editor/search`, { q: was, branch, case: 1, limit: 50 }).then(itemOf));
    if (!out) return;
    const matches = out.matches || [];
    setPlaces(matches);
    setPath(new Set(matches.map((m) => m.path)).size === 1 ? matches[0].path : '');
  };
  const save = async () => {
    const out = await run(
      () => api.post(`${appPath(app)}/visual-edit`, { old: was, new: next.trim(), branch, ...(path ? { path } : {}) }).then(itemOf),
      'The words are changed.',
    );
    if (!out) return;
    setOld('');
    setNext('');
    setPlaces(null);
    onChanged();
  };
  return (
    <Panel title="Words on the page" hint="Change a headline, a button or a sentence. It costs no credits.">
      <form
        className="ok-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (places?.length) save();
          else look();
        }}
      >
        <Field label="The words on the page now" hint="Exactly as they read, capitals too.">
          <input
            className="input"
            value={old}
            onChange={(e) => {
              setOld(e.target.value);
              setPlaces(null);
            }}
          />
        </Field>
        {places && !places.length && (
          <p className="muted">No file of this branch has exactly these words. The assistant can find and change them for you.</p>
        )}
        {places?.length > 0 && (
          <>
            <Rows
              current={path}
              items={[...new Map(places.map((m) => [m.path, m])).values()].map((m) => ({
                id: m.path,
                icon: 'file-text',
                title: String(m.text).trim(),
                sub: `${m.path}, line ${m.line}`,
              }))}
              onOpen={(row) => setPath(row.id)}
            />
            {!path && <p className="muted">They are in more than one file: choose the one to change.</p>}
            <Field label="The new words">
              <input className="input" value={next} onChange={(e) => setNext(e.target.value)} autoFocus />
            </Field>
          </>
        )}
        <div className="row">
          {places?.length ? (
            <button type="submit" className="btn btn-primary" disabled={!writable || busy || !path || !next.trim() || next.trim() === was}>
              Change the words
            </button>
          ) : (
            <button type="submit" className="btn" disabled={busy || was.length < 2}>
              Find them
            </button>
          )}
        </div>
      </form>
    </Panel>
  );
}

export function PageDesign({ app, branch, writable, onChanged }) {
  const design = useLoad(() => api.get(`${appPath(app)}/editor/landing-design`, { branch }).then(itemOf), [app.id, branch]);
  return (
    <>
      <Load
        state={design}
        isEmpty={(d) => !d?.supported}
        empty={
          <Empty icon="layout-template" title="This page has a design of its own">
            {design.data?.message || 'Its layout is changed in the files or by asking the assistant.'}
          </Empty>
        }
      >
        {(data) => (
          <Design
            key={JSON.stringify(data.design)}
            app={app}
            branch={branch}
            data={data}
            writable={writable}
            onSaved={(out) => {
              design.setData({ ...data, design: out.design || data.design });
              onChanged();
            }}
          />
        )}
      </Load>
      <Texts app={app} branch={branch} writable={writable} onChanged={onChanged} />
      <InBrowser what="Point at a part of the page" path={`/app/${seg(app.id)}/editor`}>
        Clicking on the running page to change what is there needs the page itself, which this app does not show. The website&apos;s editor
        does that, and it also has the terminal.
      </InBrowser>
    </>
  );
}
