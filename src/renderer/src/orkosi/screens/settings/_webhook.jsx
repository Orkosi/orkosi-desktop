/**
 * _webhook.jsx — one webhook: what it is told about, how it is doing, trying it, changing it, a new signing secret.
 * Routes: GET, PATCH and DELETE /settings/webhooks/:id, POST /settings/webhooks/:id/secret, POST /settings/webhooks/:id/test.
 */
import { useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Copy, Facts, Field, Load, Modal, Page, Panel, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Deliveries, Delivery } from './_deliveries.jsx';
import { Note, plural } from './_parts.jsx';
import { WebhookForm } from './_webhook-form.jsx';
import { STATUS, healthWords, nodeExample, signingFacts } from './_webhooks.js';

/** The signing secret, the one time the server returns it. */
export function Secret({ title, secret, signing, until, hours, onClose }) {
  const code = nodeExample(signing);
  return (
    <Modal
      title={title}
      wide
      footer={
        <div className="row end">
          <button type="submit" className="btn btn-primary">
            I have copied the secret
          </button>
        </div>
      }
      onSubmit={onClose}
      onClose={onClose}
    >
      <Note tone="warn">This is the only time the signing secret is shown. Copy it now and keep it where your server can read it.</Note>
      <div className="st-secret">
        <code>{secret}</code>
        <Copy text={secret} label="Copy secret" />
      </div>
      {hours > 0 && (
        <p>
          The previous secret keeps working for {plural(hours, 'hour')}
          {until ? `, until ${fmt.time(until)}` : ''}. Until then every delivery carries two signatures, one for each secret.
        </p>
      )}
      {signing && (
        <>
          <ul className="ok-stack">
            {signingFacts(signing).map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
          <div className="row between">
            <strong>How to check a signature in Node</strong>
            <Copy text={code} label="Copy the example" />
          </div>
          <pre className="st-code">{code}</pre>
        </>
      )}
    </Modal>
  );
}

export function Webhook({ id, catalogue, onBack }) {
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [panel, setPanel] = useState(null); // 'edit' | 'test'
  const [fresh, setFresh] = useState(null); // a new secret, shown once
  const [log, setLog] = useState(0);
  const path = `/settings/webhooks/${seg(id)}`;
  const state = useLoad(() => api.get(path).then(itemOf), [id]);
  const w = state.data;
  const hours = catalogue.data?.signing?.secret_overlap_hours || 0;
  const turn = async (status) => {
    const out = await run(
      () => api.patch(path, { status }),
      status === 'paused' ? 'Paused. Nothing is sent until you resume.' : 'Switched on.',
    );
    if (out !== undefined) state.reload(true);
  };
  const rotate = async () => {
    const yes = await confirm({
      title: 'Make a new signing secret?',
      body:
        hours > 0
          ? `The current secret keeps working for ${plural(hours, 'hour')}. During that time every delivery carries two signatures, one for each secret, so nothing is lost while you switch your server.`
          : 'The current secret stops working at once: deliveries are signed with the new one only.',
      yes: 'Make a new secret',
    });
    const out = yes && itemOf(await run(() => api.post(`${path}/secret`)));
    if (!out) return;
    setFresh(out);
    state.reload(true);
  };
  const remove = async () => {
    const yes = await confirm({
      title: `Delete ${w.name}?`,
      body: 'Orkosi stops calling this address and its delivery log is removed. This cannot be undone.',
      yes: 'Delete webhook',
      danger: true,
    });
    if (!yes) return;
    if ((await run(() => api.del(path).then(() => true))) === undefined) return;
    toast(`${w.name} is deleted.`, 'ok');
    onBack();
  };
  const [words, tone] = STATUS[w?.status] || ['', 'muted'];
  return (
    <Page
      title={w?.name || 'Webhook'}
      hint={w?.url}
      back={{ label: 'All webhooks', onClick: onBack }}
      actions={
        w && (
          <>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => setPanel('test')}>
              Send a test event
            </button>
            <button type="button" className="btn" disabled={busy || !catalogue.data} onClick={() => setPanel('edit')}>
              Edit
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => turn(w.status === 'active' ? 'paused' : 'active')}>
              {w.status === 'active' ? 'Pause' : w.status === 'disabled' ? 'Switch on again' : 'Resume'}
            </button>
          </>
        )
      }
    >
      {asking}
      <Load state={state}>
        {() => (
          <>
            {w.status === 'disabled' && (
              <Note
                tone="bad"
                title={`Orkosi switched this webhook off${w.disabled_at ? ` on ${fmt.date(w.disabled_at)}` : ''} after repeated failures.`}
              >
                {w.disabled_reason ? `Last problem: ${w.disabled_reason}. ` : ''}When your server answers again, switch it on.
              </Note>
            )}
            {w.status === 'paused' && <Note>You paused this webhook. Events that happen while it is paused are not sent later.</Note>}
            {w.previous_secret_valid_until && (
              <Note>The previous signing secret keeps working until {fmt.time(w.previous_secret_valid_until)}.</Note>
            )}
            <Panel
              title="About"
              actions={
                <>
                  <button type="button" className="btn btn-sm" disabled={busy} onClick={rotate}>
                    New signing secret
                  </button>
                  <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={remove}>
                    Delete
                  </button>
                </>
              }
            >
              <Facts
                items={[
                  [
                    'Status',
                    <Badge key="s" tone={tone}>
                      {words}
                    </Badge>,
                  ],
                  ['Events', w.all_events ? 'Every event, including ones added later' : (w.events || []).join(', ') || 'None'],
                  ['Extra headers', w.header_names?.length ? `${w.header_names.join(', ')} (the values are hidden)` : 'None'],
                  ['Health', healthWords(w)],
                  ['Created', fmt.time(w.created_at)],
                ]}
              />
            </Panel>
            <Deliveries
              key={log}
              endpoint={w}
              names={(catalogue.data?.groups || []).flatMap((g) => g.events.map((e) => e.name))}
              days={catalogue.data?.delivery?.log_retention_days}
              onChanged={() => state.reload(true)}
            />
          </>
        )}
      </Load>
      {panel === 'edit' && (
        <WebhookForm
          endpoint={w}
          catalogue={catalogue.data}
          onClose={() => setPanel(null)}
          onSaved={() => {
            setPanel(null);
            state.reload(true);
          }}
        />
      )}
      {panel === 'test' && (
        <TestEvent
          endpoint={w}
          groups={catalogue.data?.groups || []}
          onClose={() => setPanel(null)}
          onSent={() => {
            setLog((n) => n + 1);
            state.reload(true);
          }}
        />
      )}
      {fresh && (
        <Secret
          title="New signing secret"
          secret={fresh.secret}
          signing={catalogue.data?.signing}
          hours={fresh.overlap_hours}
          until={fresh.previous_secret_valid_until}
          onClose={() => setFresh(null)}
        />
      )}
    </Page>
  );
}

const TEST = 'webhook.test';

function TestEvent({ endpoint, groups, onSent, onClose }) {
  const { run, busy } = useAct();
  const [event, setEvent] = useState(TEST);
  const [sent, setSent] = useState(null);
  const about = groups.flatMap((g) => g.events).find((e) => e.name === event)?.description;
  const send = async () => {
    const out = await run(() => api.post(`/settings/webhooks/${seg(endpoint.id)}/test`, { event }));
    if (out === undefined) return;
    setSent(itemOf(out));
    onSent();
  };
  return (
    <Modal
      title="Send a test event"
      hint={`The example of the event is sent to ${endpoint.name} now, signed like a real one.`}
      wide={Boolean(sent)}
      busy={busy}
      yes={sent ? 'Send another' : 'Send the test'}
      onSubmit={send}
      onClose={onClose}
    >
      <Field label="Event" hint={about}>
        <select
          className="input select"
          value={event}
          onChange={(e) => {
            setEvent(e.target.value);
            setSent(null);
          }}
        >
          {!groups.some((g) => g.events.some((e) => e.name === TEST)) && <option value={TEST}>{TEST}</option>}
          {groups.map((g) => (
            <optgroup key={g.key} label={g.label}>
              {g.events.map((e) => (
                <option key={e.name} value={e.name}>
                  {e.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </Field>
      {sent && (
        <>
          <Note tone={sent.result === 'delivered' ? 'ok' : 'bad'}>
            {sent.result === 'delivered' ? 'Your server accepted the test.' : 'The test did not arrive. See below what came back.'}
          </Note>
          <Delivery delivery={sent} />
        </>
      )}
    </Modal>
  );
}
