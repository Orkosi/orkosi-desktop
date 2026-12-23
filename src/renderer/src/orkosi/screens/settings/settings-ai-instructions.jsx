/**
 * Settings › AI Instructions: the standing rules the agents read before every task, the workspace's for every
 * product and the product's own. The product's list is saved whole, one line for each instruction.
 * Routes: GET/POST /customer/rules, PATCH/DELETE /customer/rules/:id, GET/PATCH /customer/product-rules.
 */
import { useState } from 'react';
import { api, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Load, Page, Panel, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { count } from './_parts.jsx';

const oneLine = (text) => text.trim().replace(/\s*\n+\s*/g, ' ');

export default function AiInstructions() {
  const { product } = useOrkosi();
  const path = '/customer/product-rules';
  const write = (rules) => api.patch(path, { product_slug: product.slug, instructions: rules.join('\n') });
  return (
    <Page narrow>
      <Rules
        title="Every product"
        hint="Rules your agents follow on every task, whatever the product: your conventions, your tone, what never to do."
        placeholder="For example: write in British English. Never name a competitor."
        read={() => api.get('/customer/rules')}
        add={(_all, text) => api.post('/customer/rules', { rule: text })}
        change={(_all, id, text) => api.patch(`/customer/rules/${seg(id)}`, { rule: text })}
        remove={(_all, id) => api.del(`/customer/rules/${seg(id)}`)}
      />
      {product ? (
        <Rules
          key={product.slug}
          title={`Only ${product.name}`}
          hint="Rules for this product alone, read after the ones above. Pick another product at the top of the left bar to see its own."
          placeholder="For example: prices are always shown with VAT. Use the green of the logo for buttons."
          read={() => api.get(path, { product_slug: product.slug })}
          add={(all, text) => write([...all.map((r) => r.rule), oneLine(text)])}
          change={(all, id, text) => write(all.map((r) => (r.id === id ? oneLine(text) : r.rule)))}
          remove={(all, id) => write(all.filter((r) => r.id !== id).map((r) => r.rule))}
        />
      ) : (
        <Panel title="One product">
          <p className="muted">You have no product yet. Its instructions appear here once you create one.</p>
        </Panel>
      )}
    </Page>
  );
}

function Rules({ title, hint, placeholder, read, add, change, remove }) {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const state = useLoad(read, []);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(null); // { id, text }
  const rules = state.data?.rules || [];
  const max = state.data?.max;
  const full = Number(max) > 0 && rules.length >= max;
  const act = async (write, done) => {
    if (!(await run(write, done))) return false;
    await state.reload(true);
    return true;
  };
  const drop = async (rule) => {
    const yes = await confirm({ title: 'Delete this instruction?', body: rule.rule, yes: 'Delete', danger: true });
    if (yes) act(() => remove(rules, rule.id), 'Instruction removed.');
  };
  return (
    <Panel
      title={title}
      hint={hint}
      actions={max ? <Badge tone={full ? 'warn' : 'muted'}>{`${count(rules.length)} of ${count(max)}`}</Badge> : null}
    >
      {asking}
      <Load state={state}>
        {() => (
          <div className="ok-stack">
            {rules.length === 0 && <p className="muted">None yet. Add the first one below.</p>}
            <ul className="st-list" aria-label={`Instructions: ${title}`}>
              {rules.map((r) =>
                editing?.id === r.id ? (
                  <li key={r.id}>
                    <textarea
                      className="input"
                      rows={2}
                      autoFocus
                      aria-label="Edit the instruction"
                      value={editing.text}
                      onChange={(e) => setEditing({ id: r.id, text: e.target.value })}
                    />
                    <span className="row">
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditing(null)}>
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        disabled={busy || !editing.text.trim()}
                        onClick={async () =>
                          (await act(() => change(rules, r.id, editing.text.trim()), 'Instruction updated.')) && setEditing(null)
                        }
                      >
                        Save
                      </button>
                    </span>
                  </li>
                ) : (
                  <li key={r.id}>
                    <span>{r.rule}</span>
                    <span className="row">
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        disabled={busy}
                        onClick={() => setEditing({ id: r.id, text: r.rule })}
                      >
                        Edit
                      </button>
                      <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => drop(r)}>
                        Delete
                      </button>
                    </span>
                  </li>
                ),
              )}
            </ul>
            {full ? (
              <p className="muted">
                {count(max)} of {count(max)} used. Delete one to add another.
              </p>
            ) : (
              <>
                <textarea
                  className="input"
                  rows={3}
                  aria-label={`New instruction: ${title}`}
                  placeholder={placeholder}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                />
                <div className="row end">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy || !draft.trim()}
                    onClick={async () => (await act(() => add(rules, draft.trim()), 'Instruction added.')) && setDraft('')}
                  >
                    Add instruction
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </Load>
    </Panel>
  );
}
