/**
 * _messaging.jsx — a messaging service connected with the values of its own console, what Orkosi checked, and one
 * channel: check it, name it, disconnect it.
 *
 *   POST   /api/marketing/messaging/channels/:kind         the fields of the kind and product_slug
 *   GET    /api/marketing/messaging/channels/:id
 *   POST   /api/marketing/messaging/channels/:id/verify
 *   PATCH  /api/marketing/messaging/channels/:id           { display_name }
 *   DELETE /api/marketing/messaging/channels/:id           → { vendor_note }
 */
import { useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Copy, Facts, Field, Icon, Modal, Out, useAct, useConfirm } from '../../kit.jsx';
import { MESSAGING, stateOf } from './_model.js';
import { useFields } from './_parts.jsx';

/** What was checked at the service, and the address it asks for when it cannot be set from here. */
function Setup({ channel }) {
  const setup = channel.setup;
  return (
    <>
      {channel.checks?.length > 0 && (
        <ul className="ok-rows">
          {channel.checks.map((c) => (
            <li key={c.key} className="cn-choice">
              <Icon name={c.ok ? 'circle-check' : 'triangle-alert'} className={c.ok ? 'is-ok' : 'is-warn'} /> {c.message}
            </li>
          ))}
        </ul>
      )}
      {setup?.webhook_url && (
        <Field label="Address to paste in the service" hint="It sends the messages of your account to your inbox.">
          <span className="row">
            <input className="input mono" readOnly value={setup.webhook_url} />
            <Copy text={setup.webhook_url} />
          </span>
        </Field>
      )}
      {setup?.verify_token && (
        <Field label="Token" hint="The service asks for it next to the address.">
          <span className="row">
            <input className="input mono" readOnly value={setup.verify_token} />
            <Copy text={setup.verify_token} />
          </span>
        </Field>
      )}
    </>
  );
}

export function ConnectMessaging({ kind, onClose, onDone }) {
  const { product } = useOrkosi();
  const { run, busy } = useAct();
  const [made, setMade] = useState(null);
  const about = MESSAGING[kind];
  const form = useFields(about.fields);
  if (made)
    return (
      <Modal title={`${about.label} is saved`} onClose={onDone} onSubmit={onDone} yes="Done">
        <Setup channel={made} />
      </Modal>
    );
  const save = async () => {
    const body = { ...form.values, product_slug: product.slug };
    const out = await run(() => api.post(`/marketing/messaging/channels/${kind}`, body).then(itemOf), `${about.label} is saved.`);
    if (!out) return;
    if (out.setup?.webhook_url || out.checks?.some((c) => !c.ok)) setMade(out);
    else onDone();
  };
  return (
    <Modal
      title={`Connect ${about.label}`}
      hint={about.about}
      onClose={onClose}
      onSubmit={save}
      yes="Connect"
      busy={busy}
      disabled={!form.ready}
      wide
    >
      <ol className="cn-steps">
        {about.steps.map((words) => (
          <li key={words}>{words}</li>
        ))}
      </ol>
      <Out href={about.site[1]}>{about.site[0]}</Out>
      {form.inputs}
    </Modal>
  );
}

export function MessagingChannel({ channel: listed, onClose, onDone }) {
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [channel, setChannel] = useState(listed);
  const about = MESSAGING[channel.kind];
  const first = channel.display_name || channel.health?.verified_name || channel.address || about?.label;
  const [name, setName] = useState(first);
  const base = `/marketing/messaging/channels/${seg(channel.id)}`;
  const [word, tone] = stateOf(channel.status, { receiving: channel.health?.receiving === true });
  const check = async () => {
    const out = await run(() => api.post(`${base}/verify`).then(itemOf), 'Checked.');
    if (out && out !== true) setChannel({ ...channel, ...out });
  };
  const remove = async () => {
    const yes = await confirm({
      title: `Disconnect ${first}?`,
      body: 'Messages sent to it no longer arrive in your inbox and nothing is sent from it. Past conversations stay.',
      yes: 'Disconnect',
      danger: true,
    });
    if (!yes) return;
    const out = await run(() => api.del(base).then(itemOf));
    if (!out) return;
    toast(out.vendor_note || `${first} is disconnected.`, 'ok');
    onDone();
  };
  return (
    <>
      <Modal
        title={first}
        hint={about?.label}
        onClose={onClose}
        footer={
          <div className="row end">
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={remove}>
              Disconnect
            </button>
            <button type="button" className="btn" disabled={busy} onClick={check}>
              Check it
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !name.trim() || name.trim() === first}
              onClick={async () => (await run(() => api.patch(base, { display_name: name.trim() }), 'Saved.')) && onDone()}
            >
              Save name
            </button>
          </div>
        }
      >
        <Facts
          items={[
            [
              'State',
              <Badge key="s" tone={tone}>
                {word}
              </Badge>,
            ],
            ['Address', channel.address],
          ]}
        />
        {channel.last_error && <p className="ok-field-error">{channel.last_error}</p>}
        <Setup channel={channel} />
        <Field label="Name in Orkosi">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
      </Modal>
      {asking}
    </>
  );
}
