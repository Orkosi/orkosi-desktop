/**
 * _transactional.jsx: the "Templates and log" tab of E-mail › Transactional: the e-mails the product itself sends
 * (a receipt, a sign-in link): whether it can, its own templates, a test, and what was sent lately.
 * Routes: GET /customer-apps/:id/email, POST …/provision, POST …/templates, POST …/send-test.
 */
import { useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import {
  Badge,
  Copy,
  Empty,
  Facts,
  Icon,
  Load,
  Meter,
  Modal,
  Panel,
  Rows,
  Skeleton,
  Stats,
  Table,
  fmt,
  toneOf,
  useAct,
  useConfirm,
  useLoad,
} from '../../kit.jsx';
import { MailText, Note, Pick, Text } from './_parts.jsx';
import { allowanceWords, mailCount, sendTiles } from './_r2-send-model.js';

const MODES = { shared_domain: 'Orkosi, from a shared address', own_provider: 'Your own e-mail provider' };

/** What the product sends itself, for the app `hub`. */
export function Transactional({ hub }) {
  const { me, go, toast } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [open, setOpen] = useState(null);
  const base = `/customer-apps/${seg(hub)}/email`;
  const state = useLoad(() => api.get(base), [hub]);

  const setUp = async () => {
    if (await run(() => api.post(`${base}/provision`), 'E-mail is set up for this product.')) state.reload(true);
  };
  const test = async ({ to, template }) => {
    setOpen(null);
    const yes = await confirm({
      title: 'Send 1 test e-mail?',
      body: `It goes to ${to} only.`,
      yes: 'Send the test',
    });
    if (!yes) return;
    const out = itemOf(
      await run(() =>
        api.post(`${base}/send-test`, { to, ...(template ? { subject: template.subject, body_html: template.body_html } : {}) }),
      ),
    );
    if (!out) return;
    if (out.error) toast(out.error);
    else toast(`Test sent to ${to}.`, 'ok');
    state.reload(true);
  };

  return (
    <Load
      state={state}
      skeleton={
        <div className="ok-stack">
          <Skeleton card height={200} />
          <Skeleton tiles={4} />
          <Skeleton rows={4} cols={4} />
        </div>
      }
    >
      {(body) => {
        const { config, templates = [], sends = [] } = itemOf(body) || {};
        const allowance = allowanceWords(config, (n) => fmt.num(n));
        const tiles = sendTiles(sends);
        if (!config)
          return (
            <>
              {asking}
              <Empty
                icon="mail"
                title="This product does not send e-mail yet"
                action={
                  <button type="button" className="btn btn-primary" disabled={busy} onClick={setUp}>
                    Set up e-mail
                  </button>
                }
              >
                Receipts, sign-in links and other messages your product sends to one person at a time.
              </Empty>
            </>
          );
        return (
          <div className="ok-stack">
            {asking}
            {open === 'test' && <TestForm own={me?.email} templates={templates} onClose={() => setOpen(null)} onSend={test} />}
            {open === 'template' && (
              <TemplateForm
                base={base}
                onClose={() => setOpen(null)}
                onSaved={() => {
                  setOpen(null);
                  state.reload(true);
                }}
              />
            )}
            {open?.mail && (
              <Modal title={open.mail.subject || 'E-mail'} wide onClose={() => setOpen(null)}>
                {open.mail.error_message && <Note tone="bad">{open.mail.error_message}</Note>}
                {open.mail.status && (
                  <Facts
                    items={[
                      [
                        'State',
                        <Badge key="s" tone={toneOf(open.mail.status)} status={open.mail.status}>
                          {fmt.words(open.mail.status)}
                        </Badge>,
                      ],
                      ['When', fmt.time(open.mail.sent_at || open.mail.created_at)],
                      [
                        'Message id',
                        open.mail.ses_message_id && (
                          <span key="id" className="em-badges">
                            <span className="ok-raw" title={open.mail.ses_message_id}>
                              {open.mail.ses_message_id}
                            </span>{' '}
                            <Copy text={open.mail.ses_message_id} />
                          </span>
                        ),
                      ],
                    ]}
                  />
                )}
                <MailText from={open.mail.from_address} to={open.mail.to_address} subject={open.mail.subject} html={open.mail.body_html} />
              </Modal>
            )}
            <Panel
              title="Sending"
              actions={
                <>
                  <button type="button" className="btn btn-sm" onClick={() => go('settings:email-provider')}>
                    Use your own provider
                  </button>
                  <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => setOpen('test')}>
                    <Icon name="send" /> Send a test
                  </button>
                </>
              }
            >
              <Facts
                items={[
                  [
                    'State',
                    <Badge key="s" tone={config.sending_ready ? 'ok' : 'warn'}>
                      {config.sending_ready ? 'Ready' : 'Not ready yet'}
                    </Badge>,
                  ],
                  ['From', config.sender_email],
                  ['Sent through', MODES[config.sending_mode] || fmt.words(config.sending_mode)],
                  ['Signature (DKIM)', config.dkim_status && fmt.words(config.dkim_status)],
                  ['Allowed senders (SPF)', config.spf_status && fmt.words(config.spf_status)],
                  ['Daily limit', allowance.limit],
                  ['Sent in the last 24 hours', allowance.sent],
                ]}
              />
              {allowance.meter && <Meter value={allowance.meter.value} of={allowance.meter.of} />}
            </Panel>
            {tiles && <Stats items={tiles.map((t) => ({ ...t, value: fmt.num(t.value) }))} />}
            <Panel
              title="Your templates"
              flush
              actions={
                <button type="button" className="btn btn-sm" onClick={() => setOpen('template')}>
                  <Icon name="plus" /> New template
                </button>
              }
            >
              <Rows
                items={templates.map((t) => ({
                  id: t.id,
                  title: t.name,
                  sub: t.subject,
                  right: fmt.date(t.created_at),
                  icon: 'mail',
                  html: t.body_html,
                }))}
                onOpen={(t) => setOpen({ mail: { subject: t.sub, body_html: t.html } })}
                empty="No template of your own yet. The ready-made ones are on the Ready-made kit tab."
              />
            </Panel>
            <Panel
              title="Sent lately"
              hint="The last 50 test e-mails of this product."
              flush
              actions={sends.length > 0 && <span className="muted">{mailCount(sends.length)}</span>}
            >
              {sends.length ? (
                <Table
                  label="Sent lately"
                  rows={sends}
                  onRow={(mail) => setOpen({ mail })}
                  cols={[
                    { key: 'to_address', label: 'To' },
                    { key: 'subject', label: 'Subject' },
                    {
                      key: 'status',
                      label: 'State',
                      render: (r) => (
                        <Badge tone={toneOf(r.status)} status={r.status}>
                          {fmt.words(r.status)}
                        </Badge>
                      ),
                    },
                    { key: 'sent_at', label: 'When', render: (r) => fmt.ago(r.sent_at || r.created_at) },
                  ]}
                />
              ) : (
                <Empty
                  icon="send"
                  title="Nothing was sent yet"
                  action={
                    <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setOpen('test')}>
                      Send a test e-mail
                    </button>
                  }
                >
                  A test e-mail shows up here with its state.
                </Empty>
              )}
            </Panel>
          </div>
        );
      }}
    </Load>
  );
}

function TestForm({ own, templates, onClose, onSend }) {
  const [to, setTo] = useState(own || '');
  const [id, setId] = useState('');
  return (
    <Modal
      title="Send a test"
      hint="A test can only go to your own account address or to a member of this workspace."
      onClose={onClose}
      onSubmit={() => onSend({ to: to.trim(), template: templates.find((t) => String(t.id) === id) })}
      yes="Go on"
      disabled={!/^\S+@\S+\.\S+$/.test(to.trim())}
    >
      <div className="ok-form">
        <Text label="Send it to" type="email" value={to} onChange={setTo} autoFocus />
        {templates.length > 0 && (
          <Pick
            label="What to send"
            value={id}
            onChange={setId}
            options={[['', 'A plain test e-mail'], ...templates.map((t) => [String(t.id), t.name])]}
          />
        )}
      </div>
    </Modal>
  );
}

function TemplateForm({ base, onClose, onSaved }) {
  const { run, busy } = useAct();
  const [form, setForm] = useState({ name: '', subject: '', body_html: '' });
  const set = (key) => (value) => setForm((was) => ({ ...was, [key]: value }));
  const save = async () => {
    const body = { name: form.name.trim(), subject: form.subject.trim(), ...(form.body_html.trim() ? { body_html: form.body_html } : {}) };
    if (await run(() => api.post(`${base}/templates`, body), 'Template saved.')) onSaved();
  };
  return (
    <Modal
      title="New template"
      wide
      onClose={onClose}
      onSubmit={save}
      yes="Save template"
      busy={busy}
      disabled={!form.name.trim() || !form.subject.trim()}
    >
      <div className="em-split">
        <div className="ok-form">
          <Text label="Name" value={form.name} onChange={set('name')} autoFocus />
          <Text label="Subject" value={form.subject} onChange={set('subject')} />
          <Text
            label="Its HTML"
            rows={10}
            mono
            value={form.body_html}
            onChange={set('body_html')}
            placeholder="<p>Thank you for your order.</p>"
          />
        </div>
        <MailText subject={form.subject} html={form.body_html} label="How it reads" />
      </div>
    </Modal>
  );
}
