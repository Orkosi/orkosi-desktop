/**
 * _infra-resource.jsx — one rented machine or database: how to connect to it, its console, and changing it.
 *
 *   POST   /api/customer-infra/resources/:id/actions       { action: 'start' | 'stop' | 'resize', plan_key? }
 *   DELETE /api/customer-infra/resources/:id
 *   POST   /api/customer-infra/resources/:id/credentials   the password of a database, asked for by the person
 *   POST   /api/customer-infra/resources/:id/host          { environment_id }    DELETE …/host
 *   and the routes of _infra-console
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Badge, Copy, Facts, Field, Modal, Panel, Table, fmt, useAct, useConfirm } from '../../kit.jsx';
import { Btn, Note, Pick } from './_parts.jsx';
import { envWord } from './_words.js';
import { Console } from './_infra-console.jsx';
import { specs } from './_infra-rent.jsx';

export const STATES = {
  pending: ['Being created', 'info'],
  provisioning: ['Being created', 'info'],
  running: ['Running', 'ok'],
  stopping: ['Stopping', 'warn'],
  stopped: ['Stopped', 'muted'],
  resizing: ['Resizing', 'info'],
  suspended: ['Paused', 'warn'],
  deleting: ['Deleting', 'warn'],
  deleted: ['Deleted', 'muted'],
  failed: ['Failed', 'bad'],
};

/** What is needed to connect, a line each; the password only after the person asked to see it. */
function linesOf(r, secret) {
  const a = r.access || {};
  const lines = [['Host', a.host]];
  if (r.kind === 'machine') {
    lines.push(
      ['User', a.ssh_user],
      ['From your terminal', a.host && a.ssh_user && `ssh ${a.ssh_user}@${a.host}`],
      ['Your key', r.ssh_public_key_fingerprint],
    );
  } else {
    lines.push(
      ['User', a.username],
      ['Database', a.database],
      ['Port', a.port],
      ['Password', secret?.password || (r.has_credentials && '••••••••')],
      ['Connection string', secret?.connection_url],
    );
  }
  return lines.filter(([, v]) => v).map(([name, value]) => ({ id: name, name, value: String(value) }));
}

/** One choice, asked before it is done: another size, a product to run here. */
function Choose({ title, label, hint, items, yes, busy, onClose, onChoose }) {
  const [value, setValue] = useState(items[0]?.[0]);
  return (
    <Modal title={title} hint={hint} onClose={onClose} onSubmit={() => onChoose(value)} yes={yes} busy={busy} disabled={!value}>
      <Field label={label}>
        <Pick value={value} onChange={setValue} items={items} />
      </Field>
    </Modal>
  );
}

export function Resource({ r, plans, places, onChange }) {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [secret, setSecret] = useState(null);
  const [choosing, setChoosing] = useState(null); // 'size' | 'product'
  const at = `/customer-infra/resources/${r.id}`;
  const [word, tone] = STATES[r.status] || [fmt.words(r.status), 'muted'];
  const plan = plans.find((p) => p.key === r.plan_key);
  const others = plans.filter((p) => p.kind === r.kind && p.key !== r.plan_key);
  const on = places.find((e) => String(e.id) === String(r.hosts_environment_id));
  const running = r.status === 'running';
  const act = async (question, send, done) => {
    if (question && !(await confirm(question))) return;
    if (await run(send, done)) {
      setChoosing(null);
      onChange();
    }
  };
  const show = async () => {
    if (secret) return setSecret(null);
    const out = await run(() => api.post(`${at}/credentials`));
    return out && setSecret(itemOf(out));
  };
  return (
    <>
      {asking}
      {choosing === 'size' && (
        <Choose
          title={`Another size for ${r.name}`}
          label="Size"
          hint="It restarts to change its size. From then on the rent is the one of the new size."
          items={others.map((p) => [p.key, `${p.label}: ${specs(p)}, ${fmt.money(p.price_cents_per_day)} a day`])}
          yes="Change the size"
          busy={busy}
          onClose={() => setChoosing(null)}
          onChoose={(plan_key) => act(null, () => api.post(`${at}/actions`, { action: 'resize', plan_key }), 'The size is being changed.')}
        />
      )}
      {choosing === 'product' && (
        <Choose
          title={`Run a product on ${r.name}`}
          label="Product"
          hint="The product moves from Orkosi's shared hosting to this machine. Its visitors are sent there once it answers."
          items={places.map((e) => [String(e.id), `${e.app_name}, ${envWord(e.env)}`])}
          yes="Move it here"
          busy={busy}
          onClose={() => setChoosing(null)}
          onChoose={(id) =>
            act(null, () => api.post(`${at}/host`, { environment_id: Number(id) }), 'The product is moving to this machine.')
          }
        />
      )}
      {r.last_error && <Note tone="bad">{r.last_error}</Note>}
      <Panel title={r.plan_label || r.name} actions={<Badge tone={tone}>{word}</Badge>}>
        <div className="ok-stack">
          <Facts
            items={[
              ['Rent', `${fmt.money(r.price_cents_per_day ?? 0)} a day`],
              ['Has', plan && specs(plan)],
              ['Engine', r.access?.engine],
              ['Where', r.region],
              ['Since', fmt.time(r.created_at)],
              ['Runs', on && `${on.app_name}, ${envWord(on.env)}`],
              [
                'ID',
                <span key="id" className="mono">
                  {r.id}
                </span>,
              ],
            ]}
          />
          <div className="ho-bar">
            {running && !r.hosts_environment_id && (
              <Btn
                icon="pause"
                busy={busy}
                onClick={() =>
                  act(
                    {
                      title: `Stop ${r.name}?`,
                      body: `Nothing on it answers until you start it again. What is stored on it is kept${plan?.stopped_cents_per_day ? `, for ${fmt.money(plan.stopped_cents_per_day)} a day` : ''}.`,
                      yes: 'Stop it',
                      danger: true,
                    },
                    () => api.post(`${at}/actions`, { action: 'stop' }),
                    'It is stopping.',
                  )
                }
              >
                Stop
              </Btn>
            )}
            {['stopped', 'suspended'].includes(r.status) && (
              <Btn
                icon="play"
                kind="btn-primary"
                busy={busy}
                onClick={() =>
                  act(
                    {
                      title: `Start ${r.name}?`,
                      body: `Its rent is ${fmt.money(r.price_cents_per_day ?? 0)} a day while it runs, from your credits.`,
                      yes: 'Start it',
                    },
                    () => api.post(`${at}/actions`, { action: 'start' }),
                    'It is starting.',
                  )
                }
              >
                Start
              </Btn>
            )}
            {['running', 'stopped'].includes(r.status) && others.length > 0 && (
              <Btn icon="cpu" busy={busy} onClick={() => setChoosing('size')}>
                Change the size
              </Btn>
            )}
            {r.kind === 'machine' && running && !r.hosts_environment_id && places.length > 0 && (
              <Btn icon="boxes" busy={busy} onClick={() => setChoosing('product')}>
                Run a product here
              </Btn>
            )}
            {r.hosts_environment_id && (
              <Btn
                busy={busy}
                onClick={() =>
                  act(
                    {
                      title: 'Move the product back?',
                      body: `${on?.app_name || 'The product'} goes back to Orkosi's shared hosting. The machine stays rented until you delete it.`,
                      yes: 'Move it back',
                    },
                    () => api.del(`${at}/host`),
                    'The product is moving back.',
                  )
                }
              >
                Move the product back
              </Btn>
            )}
            {!['deleting', 'deleted'].includes(r.status) && (
              <Btn
                icon="trash-2"
                busy={busy}
                onClick={() =>
                  act(
                    {
                      title: `Delete ${r.name}?`,
                      body: `${r.name} is removed and its rent stops today. Anything stored on it is gone. This cannot be undone.`,
                      yes: `Delete ${r.name}`,
                      danger: true,
                    },
                    () => api.del(at),
                    'Deleted. The rent has stopped.',
                  )
                }
              >
                Delete
              </Btn>
            )}
          </div>
        </div>
      </Panel>
      {linesOf(r, secret).length > 0 && (
        <Panel
          title="How to connect"
          flush
          actions={
            running &&
            r.kind === 'database' &&
            r.has_credentials && (
              <Btn icon="key-round" busy={busy} onClick={show}>
                {secret ? 'Hide the password' : 'Show the password'}
              </Btn>
            )
          }
        >
          <Table
            label="How to connect"
            rows={linesOf(r, secret)}
            cols={[
              { key: 'name', label: '', width: 160 },
              { key: 'value', label: '', render: (l) => <span className="mono ho-value">{l.value}</span> },
              { key: 'copy', label: '', align: 'right', render: (l) => !l.value.startsWith('•') && <Copy text={l.value} /> },
            ]}
          />
        </Panel>
      )}
      {running && <Console r={r} />}
    </>
  );
}
