/**
 * _wa-flow-builder.jsx: the screens of a flow and what stands on each (words and questions). What a flow may hold is
 * decided by the server: POST /marketing/whatsapp/flows/check says what is to be fixed and where, PATCH /flows/:id
 * keeps it.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Field, Panel, Toggle, useAct, useLoad } from '../../kit.jsx';
import { Bin, Btn, Pick } from './_parts.jsx';
import { WHATSAPP } from './_wa-senders.jsx';

const LABEL = {
  heading: 'Heading',
  subheading: 'Subheading',
  text: 'Text',
  caption: 'Small print',
  short_text: 'Short answer',
  long_text: 'Long answer',
  single_choice: 'Choose one',
  multi_choice: 'Choose several',
  dropdown: 'Dropdown',
  date: 'Date',
  opt_in: 'Consent checkbox',
};
const INPUT = { text: 'Text', number: 'Number', email: 'E-mail', phone: 'Phone', password: 'Password', passcode: 'Passcode' };
const WORDS = ['heading', 'subheading', 'text', 'caption'];
const CHOICES = ['single_choice', 'multi_choice', 'dropdown'];

/** The first of `base`, `base_2`, `base_3` that is not taken. */
function free(base, taken) {
  if (!taken.includes(base)) return base;
  let n = 2;
  while (taken.includes(`${base}_${n}`)) n += 1;
  return `${base}_${n}`;
}
/** WhatsApp takes capital letters and underscores only for the name of a screen. */
function screenId(screens) {
  const used = screens.map((s) => s.id);
  for (let n = screens.length; ; n += 1) {
    const letters = n < 26 ? String.fromCharCode(65 + n) : String.fromCharCode(64 + Math.floor(n / 26), 65 + (n % 26));
    if (!used.includes(`SCREEN_${letters}`)) return `SCREEN_${letters}`;
  }
}
function newPiece(screens, type) {
  const all = screens.flatMap((s) => s.components || []);
  const id = free(
    type,
    all.map((c) => c.id),
  );
  if (WORDS.includes(type)) return { id, type, text: '' };
  const key = free(
    type,
    all.map((c) => c.key),
  );
  return {
    id,
    type,
    key,
    label: '',
    required: type !== 'opt_in',
    ...(type === 'short_text' ? { input_type: 'text' } : {}),
    ...(CHOICES.includes(type)
      ? {
          options: [
            { id: 'option_1', title: '' },
            { id: 'option_2', title: '' },
          ],
        }
      : {}),
  };
}
const moved = (list, at, by) => {
  const next = [...list];
  const [one] = next.splice(at, 1);
  next.splice(at + by, 0, one);
  return next;
};

function Options({ piece, set, max }) {
  const list = piece.options || [];
  return (
    <div className="ok-stack">
      {list.map((o, n) => (
        <div key={o.id} className="cm-line">
          <input
            className="input"
            aria-label={`Choice ${n + 1}`}
            placeholder={`Choice ${n + 1}`}
            value={o.title}
            maxLength={30}
            onChange={(e) => set({ options: list.map((x) => (x.id === o.id ? { ...x, title: e.target.value } : x)) })}
          />
          <Bin label={`Remove choice ${n + 1}`} onClick={() => set({ options: list.filter((x) => x.id !== o.id) })} />
        </div>
      ))}
      {list.length < (max || 20) && (
        <span>
          <Btn
            icon="plus"
            onClick={() =>
              set({
                options: [
                  ...list,
                  {
                    id: free(
                      `option_${list.length + 1}`,
                      list.map((o) => o.id),
                    ),
                    title: '',
                  },
                ],
              })
            }
          >
            Add a choice
          </Btn>
        </span>
      )}
    </div>
  );
}

function Piece({ piece, builder, problems, first, last, set, move, remove }) {
  const kind = builder.components.find((c) => c.type === piece.type) || {};
  const words = WORDS.includes(piece.type);
  return (
    <div className="cm-rule">
      <div className="ok-row-words">
        <span className="cm-label">{LABEL[piece.type] || piece.type}</span>
        <input
          className="input"
          aria-label={words ? LABEL[piece.type] : 'Question'}
          placeholder={words ? 'The words' : 'The question'}
          maxLength={kind.max}
          value={(words ? piece.text : piece.label) || ''}
          onChange={(e) => set(words ? { text: e.target.value } : { label: e.target.value })}
        />
        {piece.type === 'short_text' && (
          <Pick
            label="Kind of answer"
            value={piece.input_type}
            onChange={(input_type) => set({ input_type })}
            options={builder.input_types.map((id) => ({ id, label: INPUT[id] || id }))}
          />
        )}
        {['short_text', 'long_text', 'date'].includes(piece.type) && (
          <input
            className="input"
            aria-label="Help under the question"
            placeholder="Help under the question"
            maxLength={80}
            value={piece.helper || ''}
            onChange={(e) => set({ helper: e.target.value })}
          />
        )}
        {CHOICES.includes(piece.type) && <Options piece={piece} set={set} max={kind.max_options} />}
        {piece.type === 'opt_in' && (
          <input
            className="input"
            aria-label="Address of the terms"
            placeholder="https:// address of the terms"
            value={piece.url || ''}
            onChange={(e) => set({ url: e.target.value })}
          />
        )}
        {!words && <Toggle checked={piece.required} label="Has to be answered" onChange={(required) => set({ required })} />}
        {problems.map((p) => (
          <span key={p.message} className="ok-field-error">
            {p.message}
          </span>
        ))}
      </div>
      <span className="cm-actions">
        <Btn icon="arrow-up" aria-label="Move up" disabled={first} onClick={() => move(-1)} />
        <Btn icon="arrow-down" aria-label="Move down" disabled={last} onClick={() => move(1)} />
        <Bin label="Remove this piece" onClick={remove} />
      </span>
    </div>
  );
}

export function FlowBuilder({ flow, builder, onSaved }) {
  const [name, setName] = useState(flow.name);
  const [screens, setScreens] = useState(flow.definition?.screens || []);
  const { run, busy } = useAct();
  const locked = flow.status !== 'draft';
  const written = JSON.stringify(screens);
  const check = useLoad(() => api.post(`${WHATSAPP}/flows/check`, { definition: { screens } }), [written], { skip: locked });
  const problems = [...(itemOf(check.data)?.problems || []), ...(flow.validation_errors || [])];
  const at = (screen, piece) => problems.filter((p) => p.screen === screen && (p.component ?? null) === piece);
  const change = (n, more) => setScreens(screens.map((s, i) => (i === n ? { ...s, ...more } : s)));
  const dirty = name !== flow.name || written !== JSON.stringify(flow.definition?.screens || []);
  if (locked)
    return (
      <Panel title="What it asks" hint="A flow that was published can no longer be changed. Duplicate it to make another.">
        {screens.map((s) => (
          <div key={s.id} className="cm-rule">
            <div className="ok-row-words">
              <strong>{s.title}</strong>
              {(s.components || []).map((c) => (
                <span key={c.id} className="muted">
                  {LABEL[c.type]}: {c.label || c.text}
                </span>
              ))}
            </div>
          </div>
        ))}
      </Panel>
    );
  return (
    <Panel
      title="What it asks"
      actions={
        <Btn
          primary
          disabled={busy || !dirty || !name.trim()}
          onClick={async () =>
            (await run(() => api.patch(`${WHATSAPP}/flows/${flow.id}`, { name: name.trim(), definition: { screens } }), 'Saved.')) &&
            onSaved()
          }
        >
          Save
        </Btn>
      }
    >
      <div className="ok-stack">
        <Field label="Name (only you see it)">
          <input className="input" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        {problems
          .filter((p) => p.screen === null || p.screen === undefined)
          .map((p) => (
            <p key={p.message} className="cm-note is-warn">
              {p.message}
            </p>
          ))}
        {screens.map((s, n) => (
          <section key={s.id} className="cm-side" aria-label={`Screen ${n + 1}`}>
            <div className="ok-form-row">
              <Field label={`Title of screen ${n + 1}`}>
                <input className="input" maxLength={60} value={s.title} onChange={(e) => change(n, { title: e.target.value })} />
              </Field>
              <Field label="Words on its button">
                <input className="input" maxLength={35} value={s.button || ''} onChange={(e) => change(n, { button: e.target.value })} />
              </Field>
              {screens.length > 1 && (
                <Bin label={`Remove screen ${n + 1}`} onClick={() => setScreens(screens.filter((_s, i) => i !== n))} />
              )}
            </div>
            {[...at(n, null), ...at(n, 'button')].map((p) => (
              <span key={p.message} className="ok-field-error">
                {p.message}
              </span>
            ))}
            {(s.components || []).map((c, i) => (
              <Piece
                key={c.id}
                piece={c}
                builder={builder}
                problems={at(n, c.id)}
                first={!i}
                last={i === s.components.length - 1}
                set={(more) => change(n, { components: s.components.map((x) => (x.id === c.id ? { ...x, ...more } : x)) })}
                move={(by) => change(n, { components: moved(s.components, i, by) })}
                remove={() => change(n, { components: s.components.filter((x) => x.id !== c.id) })}
              />
            ))}
            <Pick
              label={`Add to screen ${n + 1}`}
              value=""
              onChange={(type) => type && change(n, { components: [...(s.components || []), newPiece(screens, type)] })}
              options={[
                { id: '', label: 'Add a piece' },
                ...builder.components.map((c) => ({ id: c.type, label: LABEL[c.type] || c.type })),
              ]}
            />
          </section>
        ))}
        {screens.length < (builder.limits.screens || 20) && (
          <span>
            <Btn
              icon="plus"
              onClick={() => setScreens([...screens, { id: screenId(screens), title: '', button: 'Continue', components: [] }])}
            >
              Add a screen
            </Btn>
          </span>
        )}
      </div>
    </Panel>
  );
}
