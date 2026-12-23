/**
 * _infra-rent.jsx — renting a machine or a database: its size, its name, and what it costs before it is asked for.
 *
 *   POST /api/customer-infra/resources   { kind, plan_key, name, ssh_public_key? }
 */
import { useState } from 'react';
import { api } from '../../api.js';
import { Field, Modal, fmt, useAct } from '../../kit.jsx';

export const specs = (p) => `${p.vcpu} CPU, ${p.ram_gb} GB memory, ${p.disk_gb} GB disk`;

export function Rent({ kind, plans, onClose, onDone }) {
  const [key, setKey] = useState(plans[0]?.key);
  const [sure, setSure] = useState(false);
  const [name, setName] = useState('');
  const [ssh, setSsh] = useState('');
  const { run, busy } = useAct();
  const plan = plans.find((p) => p.key === key);
  const machine = kind.kind === 'machine';
  const bad = name && !/^[A-Za-z0-9][A-Za-z0-9 ._-]*$/.test(name.trim());
  const rent = async () => {
    const body = {
      kind: kind.kind,
      plan_key: plan.key,
      name: name.trim(),
      ...(machine && ssh.trim() ? { ssh_public_key: ssh.trim() } : {}),
    };
    if (await run(() => api.post('/customer-infra/resources', body), `${plan.label} is rented and is being created.`)) {
      onDone();
      onClose();
    }
  };
  if (sure)
    return (
      <Modal title={`Rent ${plan.label}?`} onClose={() => setSure(false)} onSubmit={rent} yes="Confirm and rent" busy={busy}>
        <p>
          &quot;{name.trim()}&quot; costs {fmt.money(plan.price_cents_per_day)} per day of use from your credits, about{' '}
          {fmt.money(plan.price_cents_per_month)} a month. The first day is charged now. It stops the moment you delete it.
        </p>
      </Modal>
    );
  return (
    <Modal
      title={`Rent a ${kind.title.toLowerCase()}`}
      hint={kind.words}
      onClose={onClose}
      onSubmit={() => setSure(true)}
      yes="Continue"
      disabled={!plan || !name.trim() || Boolean(bad)}
      wide
    >
      <fieldset className="ho-choices" aria-label="Size">
        {plans.map((p) => (
          <label key={p.key} className={`ho-choice ${key === p.key ? 'is-on' : ''}`}>
            <input type="radio" name="plan" value={p.key} checked={key === p.key} onChange={() => setKey(p.key)} />
            <span>
              <strong>{p.label}</strong>
              <small>{specs(p)}</small>
            </span>
            <span>{fmt.money(p.price_cents_per_month)} a month</span>
          </label>
        ))}
      </fieldset>
      <Field label="Name" error={bad ? 'Letters, numbers, spaces, dots and dashes, starting with a letter or a number.' : ''}>
        <input
          className="input"
          value={name}
          maxLength={60}
          placeholder={machine ? 'web-1' : 'app-db'}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      {machine && (
        <Field label="Your SSH public key (optional)" hint="To sign in from your own terminal too. The app has a terminal of its own.">
          <textarea className="input mono" rows={2} value={ssh} placeholder="ssh-ed25519 AAAA…" onChange={(e) => setSsh(e.target.value)} />
        </Field>
      )}
    </Modal>
  );
}
