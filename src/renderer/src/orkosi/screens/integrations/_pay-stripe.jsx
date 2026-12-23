/**
 * _pay-stripe.jsx — the product's Stripe account: what its clients can do now, connecting one on Stripe's own page (in
 * the person's browser) or with keys of their own, what Stripe still needs, a test charge, and disconnecting.
 *
 *   POST   /api/customer-apps/:appId/stripe/express | /stripe/connect        { url } of Stripe's page
 *   POST   /api/customer-apps/:appId/stripe/express/link | /express/dashboard-link   { url }
 *   POST   /api/customer-apps/:appId/stripe/express/refresh, /stripe/test-charge
 *   PUT    /api/customer-apps/:appId/stripe/keys      { publishable_key, secret_key, mode }, never answered back
 *   DELETE /api/customer-apps/:appId/stripe
 */
import { useEffect, useRef, useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Facts, Field, Icon, Modal, Panel, fmt, useAct } from '../../kit.jsx';
import { NetworkMark } from '../../NetworkMark.jsx';
import { Choice, Note, useBrowserStep } from './_app.jsx';
import { RailMeter } from './_r2-integ-pay-dash.jsx';
import { STATES, STOPPING, VIA, disconnectLines, keyProblems, needsOf, siteName } from './_pay-words.js';

function KeysForm({ base, onSaved }) {
  const { run, busy } = useAct();
  const [mode, setMode] = useState('test');
  const [pk, setPk] = useState('');
  const [sk, setSk] = useState('');
  const wrong = keyProblems(pk, sk, mode);
  const save = async (e) => {
    e.preventDefault();
    const body = { publishable_key: pk.trim(), secret_key: sk.trim(), mode };
    if (!(await run(() => api.put(`${base}/stripe/keys`, body), 'Stripe keys saved for this product.'))) return;
    setPk('');
    setSk('');
    onSaved();
  };
  return (
    <form className="ok-form" onSubmit={save}>
      <p className="muted">
        From your Stripe dashboard, Developers › API keys. The secret key is stored encrypted and never shown again. Your app receives the
        keys and its webhook is registered in your Stripe for you: nothing to paste twice.
      </p>
      <Choice
        label="Stripe mode"
        value={mode}
        onChange={setMode}
        items={[
          { id: 'test', label: 'Test', hint: 'Stripe’s test cards only (4242 4242 4242 4242), no real money.' },
          { id: 'live', label: 'Live', hint: 'Your users pay with real cards and the money lands in your Stripe account.' },
        ]}
      />
      <Field label="Publishable key" error={wrong.publishable}>
        <input
          className="input mono"
          name="publishable_key"
          autoComplete="off"
          spellCheck={false}
          value={pk}
          onChange={(e) => setPk(e.target.value)}
        />
      </Field>
      <Field label="Secret key" error={wrong.secret} hint={wrong.note}>
        <input
          className="input mono"
          name="secret_key"
          type="password"
          autoComplete="off"
          value={sk}
          onChange={(e) => setSk(e.target.value)}
        />
      </Field>
      <div className="row">
        <button
          type="submit"
          className="btn btn-primary"
          disabled={busy || !pk.trim() || !sk.trim() || Boolean(wrong.publishable || wrong.secret)}
        >
          Save keys
        </button>
      </div>
    </form>
  );
}

/** A product with no account yet: the two ways, the first one recommended. */
function Choose({ base, status, step, onSaved }) {
  const { go } = useOrkosi();
  const possible = status.express_available !== false || status.connect_available === true;
  const [way, setWay] = useState(possible ? 'connect' : 'keys');
  const fee = Number(status.fee_percent) || 0;
  if (status.rail?.allowed === false && way === 'connect')
    return (
      <>
        <Note
          icon="lock"
          action={
            <button type="button" className="btn btn-sm btn-primary" onClick={() => go('plan')}>
              See paid plans
            </button>
          }
        >
          <strong>Get paid.</strong> Taking payments through a Stripe account opened from here is included in every paid plan.
        </Note>
        <button type="button" className="ok-out" onClick={() => setWay('keys')}>
          Use my own Stripe keys instead
        </button>
      </>
    );
  const limit = status.rail?.limited
    ? ` Your plan covers ${fmt.money(status.rail.cap_cents, 'USD')} of sales this way. Past it the checkout pauses and renewals are not charged until you switch to your own Stripe keys, which have no limit.`
    : '';
  return (
    <>
      <Choice
        label="How do you want to take payments?"
        value={way}
        onChange={setWay}
        items={[
          {
            id: 'connect',
            label: 'Stripe Connect (recommended)',
            hint: 'A Stripe account of your own, opened from here in about three minutes. Your buyers pay you directly.',
          },
          { id: 'keys', label: 'My own Stripe keys', hint: 'Paste the API keys of a Stripe account you already run. No sales limit.' },
        ]}
      />
      {way === 'keys' ? (
        <KeysForm base={base} onSaved={onSaved} />
      ) : possible ? (
        <>
          <p className="muted">
            Stripe asks for your details and your bank account, about three minutes.{' '}
            {fee > 0 ? `Orkosi keeps ${fee}% of each payment as a platform fee.` : 'Orkosi takes no fee on your sales.'}
            {limit}
          </p>
          <div className="row">
            <button type="button" className="btn btn-primary" disabled={step.busy} onClick={step.connect}>
              Connect Stripe in the browser <Icon name="external-link" size={12} />
            </button>
          </div>
        </>
      ) : (
        <p className="muted">Stripe Connect is not set up on this platform yet. Paste your Stripe API keys instead.</p>
      )}
    </>
  );
}

/** A Stripe account opened from here: what works, what Stripe still needs, and the ways into it. */
function Connected({ status, step }) {
  const needs = needsOf(status);
  const unfinished = needs.length > 0 || (!status.charges_enabled && status.state !== 'in_review');
  return (
    <>
      <div className="row">
        <Badge tone={status.charges_enabled ? 'ok' : 'warn'}>{status.charges_enabled ? 'Payments on' : 'Payments not enabled yet'}</Badge>
        <Badge tone={status.payouts_enabled ? 'ok' : 'warn'}>{status.payouts_enabled ? 'Payouts on' : 'Payouts not enabled yet'}</Badge>
      </div>
      {needs.length > 0 ? (
        <div>
          <p>Stripe still needs from you:</p>
          <ul className="in-list">
            {needs.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      ) : (
        !unfinished && <p className="muted">Stripe has everything it needs.</p>
      )}
      <div className="row">
        {unfinished && (
          <button type="button" className="btn btn-sm btn-primary" disabled={step.busy} onClick={() => step.go('express/link')}>
            Finish in Stripe, in the browser <Icon name="external-link" size={12} />
          </button>
        )}
        {(!unfinished || status.details_submitted) && (
          <button type="button" className="btn btn-sm" disabled={step.busy} onClick={() => step.go('express/dashboard-link')}>
            Stripe dashboard, in the browser <Icon name="external-link" size={12} />
          </button>
        )}
        <button type="button" className="btn btn-sm btn-ghost" disabled={step.busy} onClick={step.refresh}>
          <Icon name="refresh-cw" /> Refresh status
        </button>
        {status.status_synced_at && <span className="muted">Status from Stripe, {fmt.time(status.status_synced_at)}</span>}
      </div>
    </>
  );
}

function OwnKeys({ status }) {
  return (
    <Facts
      items={[
        ['Publishable key', <span className="mono">{status.publishable_key}</span>],
        ['Secret key', status.secret_key_set ? 'Stored, never shown' : 'Not saved'],
        ...(status.environments || []).map((env) => [
          siteName(env.env),
          `${env.keys_set ? 'Keys in the app' : 'Keys not in the app yet'}, ${env.webhook_registered ? 'webhook registered in your Stripe' : 'webhook not registered'}`,
        ]),
      ]}
    />
  );
}

function TestCharge({ base, status, onDone }) {
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const last = status.test_charge?.at ? status.test_charge : null;
  const charge = async () => {
    const out = itemOf(await run(() => api.post(`${base}/stripe/test-charge`)));
    if (!out) return;
    if (out.test_charge?.ok) toast('Test charge sent to Stripe.', 'ok');
    else toast(out.test_charge?.reason || 'Stripe declined the test charge.');
    onDone();
  };
  return (
    <>
      {status.state === 'keys_test' && (
        <div className="row">
          <button type="button" className="btn btn-sm" disabled={busy} onClick={charge}>
            Run a test charge
          </button>
          <span className="muted">Pays one US dollar with Stripe’s test card and refunds it at once. Test mode only.</span>
        </div>
      )}
      {last && (
        <Note tone={last.ok ? 'ok' : 'bad'} icon={last.ok ? 'circle-check' : 'circle-alert'}>
          {last.ok
            ? last.refunded
              ? `Test charge succeeded and was refunded (${fmt.time(last.at)}).`
              : `Test charge succeeded (${fmt.time(last.at)}); the refund is pending.`
            : `Test charge failed: ${last.reason || 'Stripe declined the payment'} (${fmt.time(last.at)}).`}
        </Note>
      )}
    </>
  );
}

/** Keys that were disconnected stay in a running site until it has restarted. */
function Stopping({ stopping, busy, onRetry }) {
  const failed = stopping.state === 'failed';
  return (
    <Note
      tone={failed ? 'bad' : stopping.state === 'stopped' ? 'ok' : 'warn'}
      icon={stopping.state === 'stopped' ? 'circle-check' : 'clock'}
      action={
        failed && (
          <button type="button" className="btn btn-sm" disabled={busy} onClick={onRetry}>
            Try again
          </button>
        )
      }
    >
      {failed
        ? 'A site could not restart and can still take payments on your Stripe keys. Press "Try again"; if it fails again, publish the site once and it starts without them.'
        : stopping.state === 'stopped'
          ? 'Payments are off. Every site of this app restarted without your Stripe keys.'
          : STATES.stopping[2]}
      <ul className="in-list">
        {(stopping.sites || []).map((site) => (
          <li key={site.env}>
            {siteName(site.env)}: {STOPPING[site.state] || fmt.words(site.state)}
          </li>
        ))}
      </ul>
    </Note>
  );
}

const STOPPING_READ_MS = 8000;

export function StripeAccount({ base, status, readonly, reload, onChanged }) {
  const { run, busy: acting } = useAct();
  const browser = useBrowserStep();
  const [away, setAway] = useState(false); // Stripe's page is open in the browser: its answer is read on return
  const [ownKeys, setOwnKeys] = useState(false);
  const [asking, setAsking] = useState(false);
  const [label, tone, sentence] = STATES[status.state] || [fmt.words(status.state), 'muted', status.sentence];
  const busy = acting || browser.busy;

  const again = useRef(reload);
  again.current = reload;
  useEffect(() => {
    if (status.state !== 'stopping') return undefined;
    const timer = setInterval(() => again.current(), STOPPING_READ_MS);
    return () => clearInterval(timer);
  }, [status.state]);

  const go = async (path) => {
    if (!(await browser.open(async () => itemOf(await api.post(`${base}/stripe/${path}`))?.url))) return;
    setAway(true);
    reload(); // the account exists from here on, unfinished: its state is asked of Stripe when the person comes back
  };
  const refresh = async () => {
    if (status.mode === 'express' && !(await run(() => api.post(`${base}/stripe/express/refresh`)))) return;
    onChanged();
  };
  const step = { busy, go, refresh, connect: () => go(status.express_available !== false ? 'express' : 'connect') };
  const disconnect = async () => {
    const out = itemOf(await run(() => api.del(`${base}/stripe`)));
    if (!out) return;
    setAsking(false);
    setAway(false);
    onChanged();
  };
  const account = status.mode === 'express' || status.mode === 'connect';
  return (
    <Panel
      label="Stripe account"
      title={
        <span className="r2i-titled">
          <NetworkMark id="stripe" size={16} /> Stripe account
        </span>
      }
      actions={<Badge tone={tone}>{label}</Badge>}
    >
      <p>{sentence}</p>
      {account && status.connected && <RailMeter rail={status.rail} />}
      {status.state === 'restricted' && status.reason && (
        <Note tone="bad" icon="circle-alert">
          Stripe says: {status.reason}
        </Note>
      )}
      {away && (
        <Note
          icon="external-link"
          action={
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={busy}
              onClick={async () => {
                await refresh();
                setAway(false);
              }}
            >
              I am done, look again
            </button>
          }
        >
          Stripe is open in your browser. When its form is finished, come back here.
        </Note>
      )}
      {status.stopping && <Stopping stopping={status.stopping} busy={busy} onRetry={disconnect} />}
      {!status.connected && !readonly && <Choose base={base} status={status} step={step} onSaved={onChanged} />}
      {status.connected && (
        <>
          <p className="muted">
            {VIA[status.mode]}
            {account &&
              (Number(status.fee_percent) > 0
                ? `. Platform fee: ${status.fee_percent}% of each payment, kept by Orkosi. Stripe takes its own fees from your Stripe balance.`
                : '. No platform fee. Stripe takes its own fees from your Stripe balance; Orkosi never holds the money.')}
          </p>
          {status.mode === 'express' && status.state !== 'reconnect' && !readonly && <Connected status={status} step={step} />}
          {status.state === 'reconnect' && !readonly && (
            <div className="row">
              <button type="button" className="btn btn-primary" disabled={busy} onClick={step.connect}>
                Connect Stripe in the browser <Icon name="external-link" size={12} />
              </button>
            </div>
          )}
          {status.mode === 'keys' && <OwnKeys status={status} />}
          {!readonly && <TestCharge base={base} status={status} onDone={reload} />}
          {!readonly && (
            <div className="row">
              {account && status.can_pay === false && (
                <button type="button" className="btn btn-sm" aria-expanded={ownKeys} onClick={() => setOwnKeys(!ownKeys)}>
                  {ownKeys ? 'Keep this Stripe account' : 'Use my own Stripe keys instead'}
                </button>
              )}
              <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => setAsking(true)}>
                Disconnect Stripe
              </button>
            </div>
          )}
          {ownKeys && (
            <KeysForm
              base={base}
              onSaved={() => {
                setOwnKeys(false);
                onChanged();
              }}
            />
          )}
        </>
      )}
      {asking && (
        <Modal
          title="Disconnect Stripe from this app?"
          hint="Here is what happens when you disconnect:"
          yes="Disconnect Stripe"
          danger
          busy={acting}
          onClose={() => setAsking(false)}
          onSubmit={disconnect}
        >
          <ul className="in-list">
            {disconnectLines(status.mode).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </Modal>
      )}
    </Panel>
  );
}
