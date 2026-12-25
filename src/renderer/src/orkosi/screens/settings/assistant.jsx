import { Activity, useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Conversations } from './_conversations.jsx';
import { Field, Icon, Load, Page, Panel, useAct, useConfirm, useLoad } from '../../kit.jsx';

const prefs = '/settings/preferences';
const choices = [
  [
    'technical',
    'Level of detail',
    [
      ['developer', 'Technical'],
      ['non_technical', 'Plain language'],
    ],
  ],
  [
    'tone',
    'Tone',
    [
      ['friendly', 'Friendly'],
      ['neutral', 'Neutral'],
      ['formal', 'Formal'],
    ],
  ],
  [
    'emojis',
    'Emoji in replies',
    [
      ['true', 'Allow'],
      ['false', 'Avoid'],
    ],
  ],
];

export default function Assistant() {
  const { params, go } = useOrkosi();
  const chats = params.conversations || params.conversation;
  const open = (
    <button type="button" className="btn btn-primary" onClick={() => go('assistant', { conversations: true })}>
      <Icon name="message-circle" /> Orkosi chat
    </button>
  );
  return (
    <>
      {chats && <Conversations key={params.conversation || 'history'} initialId={params.conversation} back={() => go('assistant')} />}
      <Activity mode={chats ? 'hidden' : 'visible'}>
        <Preferences open={open} />
      </Activity>
    </>
  );
}

function Preferences({ open }) {
  const state = useLoad(async () => itemOf(await api.get(prefs)).preferences, []);
  return (
    <Page narrow actions={open}>
      <Load state={state}>
        {(data) => (
          <>
            <Style initial={data.chat_style} />
            <Memory items={data.chat_memory || []} setItems={(chat_memory) => state.setData((s) => ({ ...s, chat_memory }))} />
          </>
        )}
      </Load>
    </Page>
  );
}

function Style({ initial }) {
  const { busy, run } = useAct();
  const [values, set] = useState(initial || {});
  const update = (key, v) => set({ ...values, [key]: v === '' ? null : v });
  const save = () => run(() => api.patch(prefs, { chat_style: values }), 'Your reply preferences are saved.');
  return (
    <Panel title="How the assistant replies" hint="These preferences follow you across devices in this workspace.">
      <div className="ok-stack">
        {choices.map(([key, label, options]) => (
          <Field key={key} label={label}>
            <select
              className="input select"
              value={String(values[key] ?? '')}
              onChange={(e) => update(key, key === 'emojis' && e.target.value ? e.target.value === 'true' : e.target.value)}
            >
              <option value="">No preference</option>
              {options.map(([id, text]) => (
                <option key={id} value={id}>
                  {text}
                </option>
              ))}
            </select>
          </Field>
        ))}
        <Field label="Reply language">
          <input
            className="input"
            placeholder="Match my message"
            maxLength={40}
            value={values.language || ''}
            onChange={(e) => update('language', e.target.value)}
          />
        </Field>
        <Field label="Instructions">
          <textarea
            className="input"
            rows={4}
            maxLength={1500}
            value={values.instructions || ''}
            onChange={(e) => update('instructions', e.target.value)}
          />
        </Field>
        <div>
          <button className="btn btn-primary" disabled={busy} onClick={save}>
            Save preferences
          </button>
        </div>
      </div>
    </Panel>
  );
}

function Memory({ items, setItems }) {
  const [message, notice] = useState('');
  const { busy, run } = useAct();
  const [confirm, asking] = useConfirm();
  const [text, set] = useState('');
  const [id, edit] = useState(null);
  const reset = () => {
    edit(null);
    set('');
  };
  async function change(remove) {
    if (remove && !(await confirm({ title: 'Forget this memory?', body: remove.text, yes: 'Forget', danger: true }))) return;
    const path = prefs + '/memory';
    const body = { text: text.trim() };
    const answer = await run(() =>
      remove ? api.del(path + '/' + seg(remove.id)) : id ? api.patch(path + '/' + seg(id), body) : api.post(path, body),
    );
    if (!answer) return;
    const data = itemOf(answer);
    setItems(data.chat_memory);
    notice(!remove && !id && !data.item ? 'This fact is already saved or your list is full.' : '');
    if (!remove || id === remove.id) reset();
  }
  return (
    <Panel title="Memory" hint="Keep facts for future conversations. Avoid private keys and passwords.">
      {asking}
      <div className="ok-stack">
        {items.map((item) => (
          <div className="row" key={item.id}>
            <span className="grow">{item.text}</span>
            <button
              className="btn btn-sm"
              disabled={busy}
              onClick={() => {
                edit(item.id);
                set(item.text);
              }}
            >
              Edit
            </button>
            <button className="btn btn-sm" disabled={busy} onClick={() => change(item)}>
              Forget
            </button>
          </div>
        ))}
        {message && <p role="status">{message}</p>}
        <Field label={id ? 'Edit memory' : 'Something to remember'}>
          <input className="input" maxLength={200} value={text} onChange={(e) => set(e.target.value)} />
        </Field>
        <div className="row">
          <button className="btn" disabled={!text.trim() || busy || (!id && items.length >= 50)} onClick={() => change(null)}>
            {id ? 'Save memory' : 'Remember'}
          </button>
          {id && (
            <button className="btn btn-ghost" onClick={reset}>
              Cancel
            </button>
          )}
        </div>
      </div>
    </Panel>
  );
}
