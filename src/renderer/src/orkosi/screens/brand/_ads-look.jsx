/**
 * _ads-look.jsx — "Look for ads": how the ads of the product are drawn. What Orkosi read of the site and why, the look
 * on three layouts, the person's own words about it, its ten settings, and its own files (a mascot, a pattern).
 *
 *   GET    /api/marketing/look?product_slug=              the desk: fields, choices, evidence, files, what is saved
 *   POST   /api/marketing/look/preview                    draws the draft on screen; nothing is saved by looking
 *   PUT    /api/marketing/look                            saves it
 *   POST   /api/marketing/look/site · /reset              reads the site again · back to what Orkosi read
 *   and, for its files, the routes of _ads-files.jsx
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Columns, Icon, Load, Panel, Picture, Toggle, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Files } from './_ads-files.jsx';
import { ADMIN_ONLY, useCanEdit } from './_parts.jsx';

const FIELDS = [
  ['motif', 'Pattern'],
  ['edge', 'Card edge'],
  ['header', 'Header'],
  ['card', 'Card colour'],
  ['accent', 'Accent'],
  ['case', 'Headline case'],
  ['alignment', 'Alignment'],
  ['density', 'Space'],
];
const CORNERS = [
  [0, 'Square'],
  [6, 'Slightly rounded'],
  [14, 'Rounded'],
  [22, 'Very round'],
];
const cornerOf = (n) => (CORNERS.find(([most]) => Number(n) <= most) || CORNERS[3])[0];

const draftOf = (desk) => ({
  instructions: desk.saved?.instructions || '',
  settings: { ...desk.saved?.settings },
  read: desk.saved?.read || null,
});
/** What is sent: the reading of the words goes along only while they are still the words that were read. */
function bodyOf(slug, draft) {
  const instructions = draft.instructions.trim();
  return {
    product_slug: slug,
    instructions,
    settings: draft.settings,
    ...(draft.read && String(draft.read.text || '').trim() === instructions ? { read: draft.read } : {}),
  };
}
function siteLine(site) {
  if (site?.live === false) return 'This product has no live site yet, so this look comes from your brand kit alone.';
  if (!site?.read) return 'Your site has not been read yet, so this look comes from your brand kit alone.';
  if (!site.ok) return `Your site could not be read (${site.reason || 'it did not open'}), so this look comes from your brand kit alone.`;
  return `Read from ${site.host || 'your site'}.`;
}

export function AdsLook() {
  const { product } = useOrkosi();
  const desk = useLoad(() => api.get('/marketing/look', { product_slug: product.slug }).then(itemOf), [product.slug]);
  return <Load state={desk}>{(d) => <Desk key={d.saved?.saved_at || 'new'} desk={d} setDesk={desk.setData} />}</Load>;
}

function Desk({ desk, setDesk }) {
  const { product } = useOrkosi();
  const canEdit = useCanEdit();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [draft, setDraft] = useState(() => draftOf(desk));
  const [asked, setAsked] = useState(() => bodyOf(product.slug, draftOf(desk)));
  const shown = useLoad(() => api.post('/marketing/look/preview', asked).then(itemOf), [JSON.stringify(asked)]);

  const dirty =
    JSON.stringify([draft.instructions.trim(), draft.settings]) !==
    JSON.stringify([draftOf(desk).instructions.trim(), draftOf(desk).settings]);
  const fields = { ...(shown.data?.fields || desk.fields), ...draft.settings };
  const words = shown.data?.words;
  const show = (next) => setAsked(bodyOf(product.slug, next));
  // (a setting is a press: it is drawn at once. Words are drawn when the person asks, so half a sentence is never read)
  const setting = (field, value) => {
    const next = { ...draft, settings: { ...draft.settings, [field]: value } };
    setDraft(next);
    show(next);
  };
  const back = (field) => {
    const settings = { ...draft.settings };
    delete settings[field];
    const next = { ...draft, settings };
    setDraft(next);
    show(next);
  };
  const take = (out) => {
    if (!out) return;
    const next = itemOf(out);
    setDesk(next);
    setDraft(draftOf(next));
    setAsked(bodyOf(product.slug, draftOf(next)));
  };
  const save = async () =>
    take(
      await run(
        () => api.put('/marketing/look', bodyOf(product.slug, words?.read ? { ...draft, read: words.read } : draft)),
        'Saved. The next ads are drawn in it.',
      ),
    );
  const reset = async () => {
    if (
      await confirm({
        title: 'Go back to what Orkosi read?',
        body: 'Your words and your settings go away. The files you added stay.',
        yes: 'Go back',
      })
    )
      take(await run(() => api.post('/marketing/look/reset', { product_slug: product.slug }), 'Back to what Orkosi read.'));
  };
  const readSite = async () =>
    take(
      await run(
        () => api.post('/marketing/look/site', { product_slug: product.slug }, undefined, { slow: true }),
        'Your site was read again.',
      ),
    );
  const grounds = fields.grounds || [];
  const understood = (words?.understood || []).filter((u) => u.said && u.meant && !/^not applied/i.test(u.meant));
  const refusals = shown.data?.refusals || desk.refusals || [];

  return (
    <>
      {asking}
      <Panel
        title="Your ads, drawn"
        hint={dirty ? 'Nothing is saved until you save the look.' : siteLine(desk.site)}
        actions={
          <>
            {dirty && <Badge tone="warn">Not saved yet</Badge>}
            {shown.loading && <Icon name="loader-circle" className="spin" />}
          </>
        }
      >
        {shown.error ? (
          <p className="bk-note">{shown.error.message}</p>
        ) : (
          <div className="bk-cards">
            {(shown.data?.previews || []).map((p) => (
              <div key={p.id} className="bk-media">
                <Picture
                  src={p.image}
                  alt={`${p.label}, as your ads are drawn`}
                  className="bk-media-picture"
                  fit="contain"
                  fallback={<Icon name="image-off" size={18} />}
                />
                <span className="bk-media-words">
                  <span>
                    {p.label}
                    {desk.choices.grounds?.find((g) => g.id === p.ground) && (
                      <span className="muted">, on {desk.choices.grounds.find((g) => g.id === p.ground).label.toLowerCase()}</span>
                    )}
                  </span>
                  {p.problem && <span className="muted">{p.problem}</span>}
                </span>
              </div>
            ))}
          </div>
        )}
        <div className="bk-bar">
          <button type="button" className="btn btn-primary" disabled={busy || !dirty || !canEdit} onClick={save}>
            Save the look
          </button>
          {(desk.saved?.steered || dirty) && (
            <button type="button" className="btn" disabled={busy || !canEdit} onClick={reset}>
              Back to what Orkosi read
            </button>
          )}
          {desk.site?.live !== false && (
            <button type="button" className="btn" disabled={busy || !canEdit} onClick={readSite}>
              Read my site again
            </button>
          )}
          {!canEdit && <span className="muted">{ADMIN_ONLY}</span>}
        </div>
      </Panel>
      <Columns>
        <Panel title="Say it in your own words" hint="It is shown before it is saved.">
          <textarea
            className="input"
            rows={3}
            aria-label="How your ads should look"
            placeholder="No pattern, square corners, more playful"
            maxLength={desk.limits?.instructions || 1200}
            value={draft.instructions}
            disabled={!canEdit}
            onChange={(e) => setDraft({ ...draft, instructions: e.target.value })}
          />
          <div className="bk-bar">
            <button type="button" className="btn" disabled={shown.loading || !canEdit} onClick={() => show(draft)}>
              Show me
            </button>
          </div>
          {understood.length > 0 && (
            <ul className="bk-list">
              {understood.map((u) => (
                <li key={u.said}>
                  {u.said} <span className="muted">was read as: {String(u.meant).replace(/^read (by the model )?as:\s*/i, '')}</span>
                </li>
              ))}
            </ul>
          )}
          {words?.not_understood && <p className="bk-note">Not understood: {words.not_understood}</p>}
          {refusals.map((r) => (
            <p key={r} className="bk-note">
              {r}
            </p>
          ))}
        </Panel>
        <Panel title="Why it looks like this">
          <ul className="bk-list">
            {(shown.data?.evidence || desk.evidence || []).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </Panel>
      </Columns>
      <Panel title="Settings" hint="A setting you choose stays until you give it back.">
        <div className="ok-form-row">
          {FIELDS.map(([id, label]) => (
            <Setting
              key={id}
              label={label}
              mine={id in draft.settings}
              onBack={() => back(id)}
              disabled={!canEdit}
              hint={desk.choices[id]?.find((c) => c.id === fields[id])?.hint}
            >
              <select
                className="input"
                value={fields[id]}
                disabled={!canEdit}
                aria-label={label}
                onChange={(e) => setting(id, e.target.value)}
              >
                {(desk.choices[id] || []).map((c) => (
                  <option key={c.id} value={c.id} disabled={Boolean(c.closed)}>
                    {c.closed ? `${c.label} (add one first)` : c.label}
                  </option>
                ))}
              </select>
            </Setting>
          ))}
          <Setting label="Corners" mine={'radius' in draft.settings} onBack={() => back('radius')} disabled={!canEdit}>
            <select
              className="input"
              value={cornerOf(fields.radius)}
              disabled={!canEdit}
              aria-label="Corners"
              onChange={(e) => setting('radius', Number(e.target.value))}
            >
              {CORNERS.map(([n, label]) => (
                <option key={n} value={n}>
                  {label}
                </option>
              ))}
            </select>
          </Setting>
        </div>
        <div className="ok-field">
          <span className="ok-field-label">Grounds</span>
          <div className="bk-checks">
            {(desk.choices.grounds || []).map((g) => (
              <Toggle
                key={g.id}
                label={g.label}
                checked={grounds.includes(g.id)}
                // (the last one stays: an ad needs a ground)
                disabled={!canEdit || (grounds.length === 1 && grounds[0] === g.id)}
                onChange={(on) =>
                  setting(
                    'grounds',
                    desk.choices.grounds.map((c) => c.id).filter((c) => (c === g.id ? on : grounds.includes(c))),
                  )
                }
              />
            ))}
          </div>
        </div>
      </Panel>
      <Files desk={desk} busy={busy} run={run} confirm={confirm} onDesk={take} />
    </>
  );
}

const Setting = ({ label, mine, onBack, disabled, hint, children }) => (
  <div className="ok-field">
    <span className="ok-field-label">{label}</span>
    {children}
    {mine ? (
      <button type="button" className="btn btn-sm btn-ghost" disabled={disabled} onClick={onBack}>
        Give it back to Orkosi
      </button>
    ) : (
      hint && <span className="muted">{hint}</span>
    )}
  </div>
);
