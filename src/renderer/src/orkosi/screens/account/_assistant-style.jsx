/**
 * _assistant-style.jsx — how the assistant talks to the person, and what it keeps about them.
 *
 *   GET | PATCH /api/settings/preferences               { chat_style: { instructions, technical, tone, emojis, language } }
 *   POST        /api/settings/preferences/memory        { text }  → { item, chat_memory }
 *   PATCH | DELETE /api/settings/preferences/memory/:id
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Field, Load, Panel, Toggle, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Lines } from './_parts.jsx';

const MOST = 1500;
const LANGUAGES = [
  'English',
  'Portuguese',
  'Spanish',
  'French',
  'German',
  'Italian',
  'Dutch',
  'Polish',
  'Hungarian',
  'Romanian',
  'Japanese',
  'Chinese',
];

export function Manner() {
  const prefs = useLoad(() => api.get('/settings/preferences'), []);
  return (
    <Load state={prefs}>
      {(body) => {
        const mine = itemOf(body).preferences || {};
        return (
          <>
            <Style saved={mine.chat_style || {}} reload={() => prefs.reload(true)} />
            <Memory items={mine.chat_memory || []} reload={() => prefs.reload(true)} />
          </>
        );
      }}
    </Load>
  );
}

function Style({ saved, reload }) {
  const [form, setForm] = useState({
    instructions: saved.instructions || '',
    technical: saved.technical || '',
    tone: saved.tone || '',
    emojis: saved.emojis === true,
    language: saved.language || '',
  });
  const { run, busy } = useAct();
  const set = (name) => (e) => setForm({ ...form, [name]: e.target.value });
  const wanted = {
    instructions: form.instructions.trim() || null,
    technical: form.technical || null,
    tone: form.tone || null,
    // (never chosen and still off is "no wish", not "no emojis")
    emojis: form.emojis ? true : saved.emojis === null || saved.emojis === undefined ? null : false,
    language: form.language.trim() || null,
  };
  const changed = Object.keys(wanted).some((k) => wanted[k] !== (saved[k] ?? null));
  const save = async (event) => {
    event.preventDefault();
    if (await run(() => api.patch('/settings/preferences', { chat_style: wanted }), 'Saved.')) reload();
  };
  return (
    <Panel title="How the assistant talks to you">
      <form className="ac-stack" onSubmit={save}>
        <Field label="What it should know about you" hint={`${fmt.num(form.instructions.length)} of ${fmt.num(MOST)} characters.`}>
          <textarea
            className="input"
            rows={4}
            maxLength={MOST}
            value={form.instructions}
            onChange={set('instructions')}
            placeholder="For example: I run a bakery, keep answers short, and explain prices in euros."
          />
        </Field>
        <div className="ok-form-row">
          <Field label="Technical level">
            <select className="input select" value={form.technical} onChange={set('technical')}>
              <option value="">Let the assistant judge</option>
              <option value="non_technical">Plain, not technical</option>
              <option value="developer">Technical, I am a developer</option>
            </select>
          </Field>
          <Field label="Tone">
            <select className="input select" value={form.tone} onChange={set('tone')}>
              <option value="">Let the assistant judge</option>
              <option value="friendly">Friendly</option>
              <option value="neutral">Neutral</option>
              <option value="formal">Formal</option>
            </select>
          </Field>
          <Field
            label="Language"
            hint={
              form.language
                ? `Every reply is in ${form.language}, whatever language you write in.`
                : 'Not set: the assistant answers in the language you write in.'
            }
          >
            <input className="input" list="ac-languages" maxLength={40} value={form.language} onChange={set('language')} />
            <datalist id="ac-languages">
              {LANGUAGES.map((l) => (
                <option key={l} value={l} />
              ))}
            </datalist>
          </Field>
        </div>
        <Toggle label="Emojis in replies" checked={form.emojis} onChange={(emojis) => setForm({ ...form, emojis })} />
        <div className="row">
          <button type="submit" className="btn btn-primary" disabled={busy || !changed}>
            Save
          </button>
        </div>
      </form>
    </Panel>
  );
}

function Memory({ items, reload }) {
  const [words, setWords] = useState('');
  const [edit, setEdit] = useState(null);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const act = async (what, done) => {
    if (!(await run(what, done))) return false;
    reload();
    return true;
  };
  const add = async (event) => {
    event.preventDefault();
    if (await act(() => api.post('/settings/preferences/memory', { text: words.trim() }), 'It will remember.')) setWords('');
  };
  const change = async (event) => {
    event.preventDefault();
    if (await act(() => api.patch(`/settings/preferences/memory/${edit.id}`, { text: edit.text.trim() }), 'Saved.')) setEdit(null);
  };
  const forget = async (item) => {
    const yes = await confirm({ title: 'Forget this?', body: item.text, yes: 'Forget it', danger: true });
    if (yes) act(() => api.del(`/settings/preferences/memory/${item.id}`), 'Forgotten.');
  };
  return (
    <Panel
      title="What the assistant remembers about you"
      hint="The chat asks before it keeps anything you say about yourself. Only you see this list, and only in this organization."
      flush
    >
      {asking}
      <Lines
        label="What the assistant remembers"
        empty="Nothing remembered yet."
        items={items.map((item) =>
          edit?.id === item.id
            ? {
                id: item.id,
                title: (
                  <form className="ac-bar" onSubmit={change}>
                    <input
                      className="input ac-wide"
                      aria-label="Memory text"
                      maxLength={200}
                      autoFocus
                      value={edit.text}
                      onChange={(e) => setEdit({ ...edit, text: e.target.value })}
                    />
                    <button type="submit" className="btn btn-sm btn-primary" disabled={busy || !edit.text.trim()}>
                      Save
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => setEdit(null)}>
                      Cancel
                    </button>
                  </form>
                ),
              }
            : {
                id: item.id,
                icon: 'bookmark',
                title: item.text,
                sub: fmt.date(item.created_at),
                actions: (
                  <>
                    <button type="button" className="btn btn-sm" onClick={() => setEdit(item)}>
                      Edit
                    </button>
                    <button type="button" className="btn btn-sm" disabled={busy} onClick={() => forget(item)}>
                      Forget
                    </button>
                  </>
                ),
              },
        )}
      />
      <form className="ac-line ac-bar" onSubmit={add}>
        <input
          className="input ac-wide"
          aria-label="New memory"
          maxLength={200}
          value={words}
          onChange={(e) => setWords(e.target.value)}
          placeholder="For example: I am not technical"
        />
        <button type="submit" className="btn btn-sm" disabled={busy || !words.trim()}>
          Remember this
        </button>
      </form>
    </Panel>
  );
}
