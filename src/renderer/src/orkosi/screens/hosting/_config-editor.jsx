/**
 * _config-editor.jsx — adding a variable or changing one. In a product of several parts a variable belongs to one of
 * them, may take its value from another part or be generated, may be required, and may say what it is for; the server
 * keeps those four only for a variable whose part is named.
 *
 *   PUT /api/customer-apps/:appId/hosting/environments/:env/env-vars/:key
 *       { value, is_secret, component?, source?, reference?, required?, description? }
 */
import { useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { Field, Modal, Toggle, useAct, useConfirm } from '../../kit.jsx';
import { Pick } from './_parts.jsx';
import { envWord } from './_words.js';

/** Every variable of the environment. A product of several parts answers one group per part; each row names its own. */
export const varsOf = (data) =>
  data.components?.length ? data.components.flatMap((c) => (c.vars || []).map((v) => ({ ...v, component: c.name }))) : data.vars;

/** What happens to the site when a variable changes, said before it is saved. */
export const restarts = (env) =>
  env === 'prod'
    ? 'Your live site restarts with it: the new copy takes over once it answers, so visitors are not interrupted. If the product needs another value, the parts that use this one can stop working.'
    : 'The test copy restarts with it. Your live site is not touched.';

const REFERENCE = /^[a-z][a-z0-9-]{0,39}\.[a-z][a-z0-9_]{0,39}$/;

export function VarEditor({ app, env, data, given, onClose, onDone }) {
  const parts = (data.components || []).filter((c) => c.name);
  const [form, setForm] = useState({
    key: given?.key || '',
    value: given && !given.is_secret ? given.value || '' : '',
    is_secret: given ? given.is_secret : true,
    component: given?.component || parts[0]?.name || '',
    source: given?.source || 'literal',
    reference: given?.reference || '',
    required: Boolean(given?.required),
    description: given?.description || '',
  });
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const set = (more) => setForm({ ...form, ...more });
  const key = form.key.trim();
  const typed = form.source === 'literal';
  const reference = form.reference.trim();
  const problem = given
    ? ''
    : key && !/^[A-Z_][A-Z0-9_]*$/.test(key)
      ? 'Capital letters, numbers and _ only, not starting with a number.'
      : (data.managed_keys || []).includes(key)
        ? 'This one is managed by Orkosi.'
        : varsOf(data).some((v) => v.key === key && (!form.component || v.component === form.component))
          ? 'There is one with this name already. Change that one instead.'
          : '';
  const wrongReference = form.source === 'reference' && reference && !REFERENCE.test(reference);
  // (the server keeps the old words when it is sent none)
  const emptied = Boolean(given?.description) && !form.description.trim();
  const incomplete = typed ? !form.value && (!given || given.is_secret) : form.source === 'reference' && !REFERENCE.test(reference);
  const save = async () => {
    if (
      !(await confirm({
        title: given ? `Change ${key}?` : `Add ${key} to ${envWord(env)}?`,
        body: restarts(env),
        yes: given ? 'Save the change' : 'Add it',
      }))
    )
      return;
    const out = await run(
      () =>
        api.put(`${app.hub}/hosting/environments/${env}/env-vars/${seg(key)}`, {
          value: typed ? form.value : '',
          is_secret: form.is_secret,
          ...(form.component
            ? {
                component: form.component,
                source: form.source,
                reference: form.source === 'reference' ? reference : null,
                required: form.required,
                description: form.description.trim() || null,
              }
            : {}),
        }),
      `${key} is saved.`,
    );
    if (out) onDone(itemOf(out)?.deployment);
  };
  // (the question replaces the form while it is asked: two windows over each other could both be sent with Enter)
  if (asking) return asking;
  return (
    <Modal
      title={given ? `Change ${given.key}` : `Add a variable to ${envWord(env)}`}
      onClose={onClose}
      onSubmit={save}
      busy={busy}
      disabled={!key || Boolean(problem) || incomplete || emptied}
      yes={given ? 'Save' : 'Add'}
    >
      {!given && (
        <Field label="Name" error={problem}>
          <input
            className="input mono"
            value={form.key}
            placeholder="STRIPE_SECRET_KEY"
            autoFocus
            onChange={(e) => set({ key: e.target.value.toUpperCase() })}
          />
        </Field>
      )}
      {parts.length > 1 && !given && (
        <Field label="Part of the product" hint="Which part reads it.">
          <Pick value={form.component} onChange={(component) => set({ component })} items={parts.map((c) => [c.name, c.name])} />
        </Field>
      )}
      {parts.length > 0 && (
        <Field label="Its value comes from">
          <Pick
            value={form.source}
            onChange={(source) => set({ source })}
            items={[
              ['literal', 'A value you type'],
              ['reference', 'Another part, read at each deploy'],
              ['generated', 'Generated once, at the first deploy'],
            ]}
          />
        </Field>
      )}
      {form.source === 'reference' && (
        <Field
          label="Read it from"
          hint="api.url is the address of the part called api, db.url is the database, and api.some_name is a value that part has."
          error={wrongReference ? 'Write the part, a dot and the name, like api.url.' : ''}
        >
          <input
            className="input mono"
            value={form.reference}
            placeholder="api.url"
            onChange={(e) => set({ reference: e.target.value.toLowerCase() })}
          />
        </Field>
      )}
      {typed && (
        <Field
          label={given?.is_secret ? 'New value' : 'Value'}
          hint={given?.is_secret ? 'The value kept now is never shown. Any change here needs it written again.' : ''}
        >
          {form.is_secret ? (
            <input
              className="input mono"
              type="password"
              autoComplete="off"
              value={form.value}
              onChange={(e) => set({ value: e.target.value })}
            />
          ) : (
            <textarea className="input mono" rows={3} value={form.value} onChange={(e) => set({ value: e.target.value })} />
          )}
        </Field>
      )}
      {parts.length > 0 && (
        <Field label="What it is for (optional)" error={emptied ? 'It can be changed, but Orkosi does not let it be emptied.' : ''}>
          <input className="input" maxLength={500} value={form.description} onChange={(e) => set({ description: e.target.value })} />
        </Field>
      )}
      {parts.length > 0 && (
        <Toggle
          label="Required"
          hint="A deploy is refused while it has no value."
          checked={form.required}
          onChange={(required) => set({ required })}
        />
      )}
      <Toggle
        label="Secret"
        hint="A secret is kept encrypted and is not shown again after you save it."
        checked={form.is_secret}
        onChange={(v) => set({ is_secret: v, ...(given?.is_secret && !v ? { value: '' } : {}) })}
      />
    </Modal>
  );
}
