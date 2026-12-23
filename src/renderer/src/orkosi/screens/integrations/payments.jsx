/**
 * Integrations › Payments — how the product takes money: the switch, its Stripe account (_pay-stripe.jsx), what it
 * sells (_pay-plans.jsx), what is still to be done, and the money of its own customers (_pay-customers.jsx).
 *
 *   GET   /api/customer-apps/:appId/settings        { config: { payments_enabled }, readonly, kind_payments }
 *   PATCH /api/customer-apps/:appId/settings        { config: { payments_enabled } }
 *   GET   /api/customer-apps/:appId/stripe/status | /stripe/setup | /stripe/plans
 *   GET   /api/customer-apps/:appId/seller-payments { connected, product, money_units, whose_money }
 */
import { api, itemOf } from '../../api.js';
import { Badge, Icon, Load, Page, Panel, Toggle, useAct, useLoad } from '../../kit.jsx';
import { Note, WithApp, useApp } from './_app.jsx';
import { Customers } from './_pay-customers.jsx';
import { Plans } from './_pay-plans.jsx';
import { StripeAccount } from './_pay-stripe.jsx';
import { STEP_NAMES, stepWords } from './_pay-words.js';
import './integrations.css';

const STEP_ICON = { true: 'circle-check', false: 'circle' };

/** What the product's kind of business needs of its payments (a marketplace: commission, payouts). */
function KindNote({ note }) {
  return (
    <Panel title={note.title}>
      {note.intro && <p>{note.intro}</p>}
      {(note.needs || []).map((need) => (
        <div key={need.key} className={`in-check ${need.done ? 'is-done' : ''}`}>
          <Icon name={STEP_ICON[need.done === true]} size={15} />
          <span>{need.text}</span>
        </div>
      ))}
      {(note.today || []).map((line) => (
        <p key={line} className="muted">
          {line}
        </p>
      ))}
      {note.warning && (
        <Note tone="warn" icon="triangle-alert">
          {note.warning}
        </Note>
      )}
    </Panel>
  );
}

function Setup({ state }) {
  return (
    <Panel
      title="Payments setup"
      actions={
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => state.reload()}>
          <Icon name="refresh-cw" /> Refresh
        </button>
      }
    >
      <Load state={state}>
        {(body) => {
          const setup = itemOf(body);
          return (
            <>
              <p>
                {setup.ready
                  ? setup.ready_kind === 'test'
                    ? 'Ready in test mode: checkout works with Stripe’s test cards and no real money moves. Save your live keys to charge real cards.'
                    : 'Ready: your clients can pay.'
                  : 'Not ready yet: your clients cannot pay until the open steps below are done.'}
              </p>
              {(setup.steps || []).map((step) => (
                <div key={step.key} className={`in-check ${step.done ? 'is-done' : ''}`}>
                  <Icon name={step.done ? 'circle-check' : step.state === 'pending' ? 'clock' : 'circle'} size={15} />
                  <span>
                    <strong>{STEP_NAMES[step.key] || step.key}</strong>
                    <br />
                    <span className="muted">{stepWords(step)}</span>
                  </span>
                </div>
              ))}
            </>
          );
        }}
      </Load>
    </Panel>
  );
}

function Rail({ base, settings }) {
  const status = useLoad(() => api.get(`${base}/stripe/status`), [base]);
  const setup = useLoad(() => api.get(`${base}/stripe/setup`), [base]);
  const plans = useLoad(() => api.get(`${base}/stripe/plans`), [base]);
  const seller = useLoad(() => api.get(`${base}/seller-payments`), [base]);
  // (an account that changed changes what is sold, what is left to do and whose money is shown)
  const all = () => {
    status.reload(true);
    setup.reload(true);
    plans.reload(true);
    seller.reload(true);
  };
  return (
    <Load state={status}>
      {(body) => (
        <>
          <StripeAccount
            base={base}
            status={itemOf(body)}
            readonly={settings.readonly}
            reload={() => status.reload(true)}
            onChanged={all}
          />
          <Plans
            base={base}
            state={plans}
            status={itemOf(body)}
            readonly={settings.readonly}
            onChanged={() => {
              plans.reload(true);
              setup.reload(true);
            }}
          />
          <Setup state={setup} />
          {itemOf(seller.data)?.connected && <Customers base={base} overview={itemOf(seller.data)} />}
          {seller.error && (
            <Note tone="bad" icon="circle-alert">
              Your customers&apos; payments could not be read. {seller.error.message}
            </Note>
          )}
        </>
      )}
    </Load>
  );
}

export default function Payments() {
  const app = useApp();
  const state = useLoad(() => api.get(`${app.base}/settings`), [app.base], { skip: !app.base });
  const { run, busy } = useAct();
  return (
    <Page hint="How this product takes money. Connect a Stripe account or paste your own Stripe keys, then add what you sell. Your buyers pay you directly.">
      <WithApp app={app} none="Payments are set up once the product has its app.">
        <Load state={state}>
          {(body) => {
            const settings = itemOf(body);
            const on = settings.config?.payments_enabled !== false;
            return (
              <>
                {settings.kind_payments?.title && <KindNote note={settings.kind_payments} />}
                <Panel title="Payments" actions={<Badge tone={on ? 'ok' : 'muted'}>{on ? 'On' : 'Off'}</Badge>}>
                  <Toggle
                    checked={on}
                    disabled={busy || settings.readonly}
                    label="Will you take payments?"
                    hint={
                      on
                        ? 'On: checkout, subscriptions and invoices are part of this product. Connecting your payment account is one of its setup steps.'
                        : 'Off: this product takes no payments. The dashboard shows no revenue and asks for no payment account until you turn it back on.'
                    }
                    onChange={async (next) => {
                      const done = await run(
                        () => api.patch(`${app.base}/settings`, { config: { payments_enabled: next } }),
                        next ? 'Payments turned on for this product.' : 'Payments turned off for this product.',
                      );
                      if (done) state.reload(true);
                    }}
                  />
                  {settings.readonly && <p className="muted">Only an admin of this product can change it.</p>}
                </Panel>
                {on && <Rail base={app.base} settings={settings} />}
              </>
            );
          }}
        </Load>
      </WithApp>
    </Page>
  );
}
