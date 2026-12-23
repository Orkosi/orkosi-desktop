/**
 * _refill.jsx — auto top-up: a pack bought on its own when the balance runs low, up to a number of times a month.
 * Routes: GET/PUT /billing/credit-auto-topup, POST /billing/payment-method/setup.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Badge, Field, Icon, Load, Panel, Toggle, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Note, Pick } from './_parts.jsx';
import { cardWords, count, usd } from './_words.js';

export function Refill({ gate, pay }) {
  const state = useLoad(() => api.get('/billing/credit-auto-topup'), []);
  return (
    <Load state={state}>
      {(body) => {
        const config = itemOf(body) || {};
        // (an account that cannot buy a pack has nothing to refill; a rule that is still on keeps its form, to turn it off)
        if (gate?.allowed === false && !config.enabled) return null;
        return (
          <Form
            key={`${config.enabled}${config.package_slug}${config.threshold_credits}${config.max_monthly_topups}`}
            config={config}
            pay={pay}
            onSaved={() => state.reload(true)}
          />
        );
      }}
    </Load>
  );
}

function Form({ config, pay, onSaved }) {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const packs = config.available_packages || [];
  const [on, setOn] = useState(Boolean(config.enabled));
  const [pack, setPack] = useState(config.package_slug || packs[0]?.slug || '');
  const [below, setBelow] = useState(String(config.threshold_credits ?? ''));
  const [most, setMost] = useState(String(config.max_monthly_topups ?? ''));
  const chosen = packs.find((p) => p.slug === pack);
  const bad = (v, low) => v !== '' && (!/^\d+$/.test(v) || Number(v) < low);
  const save = async () => {
    if (on && !config.enabled) {
      const yes = await confirm({
        title: 'Turn on auto top-up?',
        body: `${chosen ? `${chosen.name} for ${usd(chosen.price_cents)}` : 'The pack'} is charged to your card each time the balance falls to ${count(below)} credits, at most ${count(most)} times a month.`,
        yes: 'Turn on',
      });
      if (!yes) return;
    }
    const body = {
      enabled: on,
      ...(pack ? { package_slug: pack } : {}),
      ...(below !== '' ? { threshold_credits: Number(below) } : {}),
      ...(most !== '' ? { max_monthly_topups: Number(most) } : {}),
    };
    if (await run(() => api.put('/billing/credit-auto-topup', body), on ? 'Auto top-up is on.' : 'Saved. Auto top-up is off.')) onSaved();
  };
  return (
    <Panel
      title="Auto top-up"
      hint="Buy a pack automatically when the balance runs low. It stops at your monthly limit or after repeated failed charges."
      actions={<Badge tone={config.enabled ? 'ok' : 'muted'}>{config.enabled ? 'On' : 'Off'}</Badge>}
    >
      {asking}
      <div className="ok-stack">
        {config.last_failure_reason && (
          <Note
            tone="warn"
            title={`The last automatic top-up failed${fmt.date(config.last_failure_at) ? ` on ${fmt.date(config.last_failure_at)}` : ''}.`}
          >
            {config.last_failure_reason}
          </Note>
        )}
        <Toggle checked={on} onChange={setOn} label="Refill my credits automatically" />
        <div className="ok-form-row">
          <Field label="Refill when the balance reaches" hint="credits" error={bad(below, 0) ? 'Write a whole number.' : ''}>
            <input className="input" inputMode="numeric" value={below} onChange={(e) => setBelow(e.target.value.trim())} />
          </Field>
          <Field label="Refill pack">
            <Pick value={pack} onChange={setPack} options={packs.map((p) => [p.slug, `${p.name}, ${usd(p.price_cents)}`])} />
          </Field>
          <Field
            label="Most top-ups in a month"
            hint={`${count(config.monthly_topup_count)} used this month`}
            error={bad(most, 1) ? 'Write a whole number above 0.' : ''}
          >
            <input className="input" inputMode="numeric" value={most} onChange={(e) => setMost(e.target.value.trim())} />
          </Field>
        </div>
        <div className="row between">
          <span className="muted">
            {config.has_payment_method ? `Paid with ${cardWords(config.payment_method)}.` : 'Add a card before turning auto top-up on.'}
          </span>
          <span className="row">
            <button
              type="button"
              className="btn"
              disabled={pay.busy}
              onClick={() => pay.open(() => api.post('/billing/payment-method/setup', { return_to: 'credits' }), 'The card page')}
            >
              {config.has_payment_method ? 'Change card' : 'Add a card'} in the browser <Icon name="external-link" size={12} />
            </button>
            <button type="button" className="btn btn-primary" disabled={busy || bad(below, 0) || bad(most, 1)} onClick={save}>
              Save
            </button>
          </span>
        </div>
      </div>
    </Panel>
  );
}
