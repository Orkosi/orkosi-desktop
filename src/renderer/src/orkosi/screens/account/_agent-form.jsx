/**
 * _agent-form.jsx — making an agent or changing one: who it is, its face, how it works, and what it may not do.
 *
 *   POST  /api/persona-agents/agents         PATCH /api/persona-agents/agents/:id
 *   GET   /api/persona-agents/suggest        ?exclude   a name, a role and goals that fit the products
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Field, Icon, Modal, Toggle, useAct } from '../../kit.jsx';
import { AUDIENCES, AUTONOMY, BLOCKABLE, bodyOf, formOf } from './_agents.js';
import { Face } from './_face.jsx';
import { COLOURS, FACES, SHAPES, faceKeyOf, picksOf } from './_faces.js';

const APPROVALS = [
  ['deploy', 'Deploying a product'],
  ['delete', 'Deleting anything'],
  ['big_spend', 'A big spend'],
];

export function AgentForm({ agent, onClose, onSaved }) {
  const [form, setForm] = useState(() => formOf(agent));
  const [shown, setShown] = useState([]); // the kinds already suggested: the next one is another
  const { run, busy } = useAct();
  const put = (patch) => setForm((f) => ({ ...f, ...patch }));
  const set = (name) => (e) => put({ [name]: e.target.value });
  const limit = (patch) => put({ limits: { ...form.limits, ...patch } });
  const suggest = async () => {
    const got = itemOf(await run(() => api.get('/persona-agents/suggest', { exclude: shown.join(',') || undefined })));
    if (!got?.name) return;
    const { archetype, ...words } = got;
    put(words);
    setShown([...shown, archetype].filter(Boolean));
  };
  const save = async () => {
    const body = bodyOf(form, !agent);
    const out = await run(
      () => (agent ? api.patch(`/persona-agents/agents/${agent.id}`, body) : api.post('/persona-agents/agents', body)),
      agent ? 'Saved.' : `${form.name.trim()} is ready.`,
    );
    if (out) onSaved();
  };
  return (
    <Modal
      title={agent ? `Edit ${agent.name}` : 'New agent'}
      wide
      onClose={onClose}
      onSubmit={save}
      yes={agent ? 'Save' : 'Create the agent'}
      busy={busy}
      disabled={!form.name.trim() || !form.role.trim() || !(form.web || form.telegram)}
    >
      <div className="row between">
        <Faces form={form} id={agent?.id} put={put} />
        {!agent && (
          <button type="button" className="btn btn-sm" disabled={busy} onClick={suggest}>
            <Icon name="lightbulb" /> {shown.length ? 'Suggest another' : 'Suggest one'}
          </button>
        )}
      </div>
      <div className="ok-form-row">
        <Field label="Name">
          <input className="input" autoFocus maxLength={60} value={form.name} onChange={set('name')} />
        </Field>
        <Field label="Role">
          <input className="input" maxLength={80} value={form.role} onChange={set('role')} placeholder="Builder, critic, growth lead" />
        </Field>
      </div>
      <Field label="What it pushes for" hint="Its goals steer every reply.">
        <textarea
          className="input"
          rows={2}
          maxLength={2000}
          value={form.goals}
          onChange={set('goals')}
          placeholder="What this agent pushes for in every discussion"
        />
      </Field>
      <Field label="Tone">
        <input
          className="input"
          maxLength={500}
          value={form.tone}
          onChange={set('tone')}
          placeholder="Blunt and short, or warm and careful"
        />
      </Field>
      <Field label="Instructions">
        <textarea
          className="input"
          rows={3}
          maxLength={4000}
          value={form.instructions}
          onChange={set('instructions')}
          placeholder="How this agent should work, every time: what to check, what to never do, how to answer."
        />
      </Field>
      <Field label="Memory">
        <textarea
          className="input"
          rows={3}
          maxLength={8000}
          value={form.memory}
          onChange={set('memory')}
          placeholder="What it should remember across chats. You can edit this any time."
        />
      </Field>
      <strong>Ask me before</strong>
      <div className="ac-checks">
        {APPROVALS.map(([key, label]) => (
          <label key={key} className="ac-check">
            <input
              type="checkbox"
              checked={form.approvals[key]}
              onChange={(e) => put({ approvals: { ...form.approvals, [key]: e.target.checked } })}
            />
            {label}
          </label>
        ))}
      </div>
      <strong>Where it answers</strong>
      <div className="ac-checks">
        <label className="ac-check">
          <input type="checkbox" checked={form.web} onChange={(e) => put({ web: e.target.checked })} /> Chat panel
        </label>
        <label className="ac-check">
          <input type="checkbox" checked={form.telegram} onChange={(e) => put({ telegram: e.target.checked })} /> Telegram
        </label>
      </div>
      {agent && (
        <Toggle
          label="Manager"
          hint="Reads what the other agents did and says what comes next. One per workspace."
          checked={form.is_manager}
          onChange={(is_manager) => put({ is_manager })}
        />
      )}
      <Budget form={form} set={set} />
      <Limits limits={form.limits} limit={limit} />
    </Modal>
  );
}

function Faces({ form, id, put }) {
  const picks = picksOf({ id, face_key: form.face_key });
  const choose = (name) => (e) => put({ face_key: faceKeyOf({ ...picks, [name]: Number(e.target.value) }), face_url: null });
  const pickers = [
    ['colour', 'Colour', COLOURS],
    ['shape', 'Shape', SHAPES],
    ['face', 'Face', FACES],
  ];
  return (
    <div className="ac-bar">
      <Face agent={{ id, face_key: form.face_key, face_url: form.face_url }} size={52} />
      {pickers.map(([name, label, options]) => (
        <select key={name} className="input select select-sm" aria-label={label} value={picks[name]} onChange={choose(name)}>
          {options.map((o, n) => (
            <option key={o.id} value={n}>
              {o.name}
            </option>
          ))}
        </select>
      ))}
    </div>
  );
}

const Amount = ({ label, hint, value, onChange }) => (
  <Field label={label} hint={hint}>
    <input className="input" type="number" min={0} value={value} onChange={onChange} />
  </Field>
);

function Budget({ form, set }) {
  return (
    <details className="ac-fold">
      <summary>Budget</summary>
      <div className="ok-form-row">
        <Amount
          label="Credits per day"
          value={form.daily_cap_cents}
          onChange={set('daily_cap_cents')}
          hint="It stops for the day when these are spent."
        />
        <Amount label="Credits per discussion" value={form.credit_cap_cents} onChange={set('credit_cap_cents')} />
        <Amount label="Turns per discussion" value={form.max_turns_per_session} onChange={set('max_turns_per_session')} />
      </div>
    </details>
  );
}

function Limits({ limits: l, limit }) {
  const set = (name) => (e) => limit({ [name]: e.target.value });
  const choice = (label, name, options) => (
    <Field label={label} hint={options.find(([k]) => k === l[name])?.[2]}>
      <select className="input select" value={l[name]} onChange={set(name)}>
        {options.map(([key, words]) => (
          <option key={key} value={key}>
            {words}
          </option>
        ))}
      </select>
    </Field>
  );
  return (
    <details className="ac-fold">
      <summary>Limitations</summary>
      <div className="ac-stack">
        <p className="muted">
          What this agent may never do, touch, read or spend, and when it must stay quiet. Enforced on the server, not just in the prompt.
        </p>
        <strong>It may never</strong>
        <div className="ac-checks">
          {BLOCKABLE.map(([key, label, help]) => (
            <label key={key} className="ac-check">
              <input
                type="checkbox"
                checked={l.blocked.includes(key)}
                onChange={(e) => limit({ blocked: e.target.checked ? [...l.blocked, key] : l.blocked.filter((k) => k !== key) })}
              />
              <span>
                {label}
                <span className="muted">{help}</span>
              </span>
            </label>
          ))}
        </div>
        <div className="ok-form-row">
          {choice('How far it may go', 'autonomy', AUTONOMY)}
          {choice('Who it talks to', 'audience', AUDIENCES)}
        </div>
        <Field label="Products it may touch" hint="Product slugs, comma-separated. Empty = every product of the workspace.">
          <input className="input" value={l.products} onChange={set('products')} />
        </Field>
        <Field label="Topics off limits" hint="Words it must not write about; a task or comment carrying one is refused.">
          <input className="input" value={l.topics} onChange={set('topics')} placeholder="layoffs, pricing changes" />
        </Field>
        <Field label="Data it may read" hint="Areas or tables, comma-separated. Empty = everything its tools can see.">
          <input className="input" value={l.areas} onChange={set('areas')} placeholder="board, analytics" />
        </Field>
        <Toggle
          label="Customer personal data"
          hint="Off: it is told to work from totals and never to quote a customer's name, email or address."
          checked={l.personal}
          onChange={(personal) => limit({ personal })}
        />
        <div className="ok-form-row">
          <Amount
            label="Credits per action"
            value={l.perAction}
            onChange={set('perAction')}
            hint="An action above this is refused. 0 = no cap per action."
          />
          <Amount
            label="Ask me above"
            value={l.askAbove}
            onChange={set('askAbove')}
            hint="An action above this waits for your yes. 0 = never for the price alone."
          />
        </div>
        <div className="ok-form-row">
          <Amount label="Turns per hour" value={l.turns} onChange={set('turns')} hint="0 = no limit." />
          <Amount label="Messages per day" value={l.messages} onChange={set('messages')} hint="0 = no limit." />
        </div>
        <Toggle
          label="Quiet hours"
          hint="It takes no turn between these times, on your clock."
          checked={l.quiet}
          onChange={(quiet) => limit({ quiet })}
        />
        {l.quiet && (
          <div className="ok-form-row">
            <Field label="From">
              <input className="input" type="time" value={l.from} onChange={set('from')} />
            </Field>
            <Field label="Until">
              <input className="input" type="time" value={l.to} onChange={set('to')} />
            </Field>
          </div>
        )}
      </div>
    </details>
  );
}
