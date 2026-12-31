/**
 * _new-task.jsx — asking for a new task: what is needed, the details, what kind of work it is, who does it, what it
 * may cost at most, with the price said before it is sent. The way the website creates one.
 *
 *   POST /api/customer/agents/tasks { title, description?, priority, product_slug, output_type?, max_credits?,
 *                                     max_attempts?, assignee_kind?, assignee_user_id? }
 *   POST /api/customer/agents/tasks/:id/attachments                                 its files, once it exists
 *   POST /api/tasks/estimate { title, description, output_type?, product_slug }     the price, before it exists
 *   GET  /api/customer/tasks/people, GET /api/customer/tasks/attempt-limit
 */
import { useEffect, useRef, useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Field, Modal, useLoad } from '../../kit.jsx';
import { bumpPlanLimits } from '../../use-plan-limits.js';
import { PickFiles, sendFiles } from './_task-files.jsx';
import { TYPES, creditsFigure, quoteWords } from './_words.js';

// These three cards are display names only. Keep the API's other aliases (including image and video)
// so the server retains the requested format. An empty selection still asks Orkosi to decide.
const CARD_OUTPUT = { bug: 'code', research: 'report', other: 'text' };
const WRITTEN = ['report', 'pdf', 'email', 'data', 'content', 'text'];
const normalized = (s) => s.trim().replace(/\s+/g, ' ').toLowerCase();

const SAME = 'A task with this title is already open, so it was not created again. Change the title if this is different work.';

/** @param {{ onClose: () => void, onMade: (id: number|null) => void, start?: { title?: string, description?: string } }} props */
export function NewTask({ onClose, onMade, start = {} }) {
  const { me, product, products, toast, wall } = useOrkosi();
  const active = me?.active_tenant_id || me?.tenant_id;
  const testWorkspace = me?.companies?.find((company) => company.id === active)?.is_test_fleet === true;
  const [form, setForm] = useState({
    title: start.title || '',
    description: start.description || '',
    product: product?.slug || products[0]?.slug || '',
    type: '',
    who: 'ai',
    max: '',
    tries: '',
  });
  const [files, setFiles] = useState([]);
  const [refused, setRefused] = useState(null); // { message, task? } — the server's words, and the open task it is about
  const [busy, setBusy] = useState(false);
  const people = useLoad(() => api.get('/customer/tasks/people'), []);
  const limit = useLoad(() => api.get('/customer/tasks/attempt-limit'), []);
  const most = itemOf(limit.data)?.max;
  const output = CARD_OUTPUT[form.type] || form.type;
  const written = WRITTEN.includes(output);
  const needsDetails = written && (!form.description.trim() || normalized(form.description) === normalized(form.title));
  const price = usePrice({ ...form, type: output });
  const set = (key) => (e) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    setRefused(null);
  };

  const submit = async () => {
    setBusy(true);
    setRefused(null);
    const body = { title: form.title.trim(), priority: 'p2', product_slug: form.product };
    if (form.description.trim()) body.description = form.description.trim();
    if (output) body.output_type = output;
    if (Number(form.max) > 0) body.max_credits = Number(form.max);
    if (Number(form.tries) > 0) body.max_attempts = Number(form.tries);
    if (form.who === 'none') body.assignee_kind = 'none';
    else if (form.who !== 'ai') Object.assign(body, { assignee_kind: 'user', assignee_user_id: Number(form.who) });
    try {
      const made = itemOf(await api.post('/customer/agents/tasks', body)) || {};
      if (made.skipped) {
        setRefused({ message: made.reason === 'duplicate' || !made.reason ? SAME : `Task not created (${made.reason}).`, task: made.id });
        return;
      }
      const left = made.id ? await sendFiles(made.id, files) : [];
      if (left.length) toast(`The task is created, without ${left.join(' ')}`);
      else toast('Task created. It is in your task list and starts when its turn comes.', 'ok');
      bumpPlanLimits(); // (a task spends credits: the meters read again)
      onMade(made.id ? Number(made.id) : null);
    } catch (err) {
      // (a refusal at a limit of the plan opens the wall over this form; the words stay here for when it closes)
      const walled = Boolean(wall?.(err));
      setRefused({ message: err.message, held: err.status === 402 && !walled });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="New task"
      onClose={onClose}
      onSubmit={submit}
      busy={busy}
      disabled={form.title.trim().length < 3 || !form.product || needsDetails}
      yes="Submit task"
    >
      {testWorkspace && <p role="status">This is a test workspace. Task creation may be unavailable for this account.</p>}
      <Field label="What needs to be done?">
        <input
          className="input"
          autoFocus
          maxLength={200}
          placeholder="Add the opening hours to the home page"
          value={form.title}
          onChange={set('title')}
        />
      </Field>
      <Field
        label={written ? 'Details (required)' : 'Details'}
        hint={written ? 'Describe what to include in addition to the title.' : undefined}
      >
        <textarea
          className="input"
          rows={5}
          placeholder="What it should look like, where it goes, what must not change"
          value={form.description}
          onChange={set('description')}
        />
      </Field>
      <PickFiles files={files} onChange={setFiles} />
      <div className="ok-form-row">
        <Field label="Product">
          <select className="input select" value={form.product} onChange={set('product')}>
            {products.map((p) => (
              <option key={p.slug} value={p.slug}>
                {p.name || p.slug}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Kind of work">
          <select className="input select" value={form.type} onChange={set('type')}>
            <option value="">Orkosi decides</option>
            {TYPES.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <details className="hm-more">
        <summary>Person and limits</summary>
        <div className="ok-form-row">
          <Field label="Who does it">
            <select className="input select" value={form.who} onChange={set('who')}>
              <option value="ai">Orkosi AI</option>
              <option value="none">Nobody yet</option>
              {listOf(people.data, 'people')
                .filter((p) => p.kind !== 'agent')
                .map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.name || p.email}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Most credits" hint="Empty: the usual limit of your plan.">
            <input className="input" type="number" min={1} value={form.max} onChange={set('max')} />
          </Field>
          <Field label="Most attempts" hint={most ? `Up to ${most}.` : undefined}>
            <input className="input" type="number" min={1} max={most || undefined} value={form.tries} onChange={set('tries')} />
          </Field>
        </div>
      </details>
      <p className="muted hm-small" aria-live="polite">
        {form.who !== 'ai' ? 'Nothing is spent until Orkosi AI is asked to do it.' : price}
      </p>
      {refused && (
        <div role="alert">
          <p className="is-bad">{refused.message}</p>
          {refused.task && (
            <button type="button" className="hm-link" onClick={() => onMade(Number(refused.task))}>
              Open that task
            </button>
          )}
          {/* (short of credits, the server may have kept the task on hold: the list says so) */}
          {refused.held && (
            <button type="button" className="hm-link" onClick={() => onMade(null)}>
              See your tasks
            </button>
          )}
        </div>
      )}
    </Modal>
  );
}

/** What the task will cost, asked again a moment after the words change; nothing is said while it is not known. */
function usePrice(form) {
  const [words, setWords] = useState('');
  const turn = useRef(0);
  const title = form.title.trim();
  const description = form.description.trim();
  useEffect(() => {
    const mine = (turn.current += 1);
    if (title.length < 6) {
      setWords('');
      return undefined;
    }
    const timer = setTimeout(async () => {
      try {
        const body = { title, description, product_slug: form.product, ...(form.type && { output_type: form.type }) };
        const quote = itemOf(await api.post('/tasks/estimate', body));
        if (mine !== turn.current) return;
        const cost = quoteWords(quote);
        const short =
          quote?.sufficient === false ? ` Your balance is ${creditsFigure(quote.balance_credits)}, which may not be enough.` : '';
        const terms = quote?.words ? cost.replace(/[.]$/, '') : `${cost}, billed on what it actually uses`;
        setWords(cost ? `${terms}.${short}` : '');
      } catch {
        // (a price that cannot be read does not stand in the way of the task: the server holds it when credits are short)
        if (mine === turn.current) setWords('');
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [title, description, form.product, form.type]);
  return words;
}
