/**
 * _prospects-mailboxes.jsx: the mailboxes prospects hear from, and the people who are never written to. The password of
 * a mailbox is written once and never shown back.
 * Routes (under /marketing/outbound): GET/POST /mailboxes, POST /mailboxes/product, POST /mailboxes/:id/verify,
 * DELETE /mailboxes/:id, GET/POST /suppressions, DELETE /suppressions/:id.
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg, totalOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Modal, Out, Panel, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Note, Pager, Pick, Text } from './_parts.jsx';
import { MAILBOX_STATUSES, SUPPRESSION_REASONS, suppressionRemovable } from './_prospect-words.js';
import { emptyMailboxForm, mailboxBody, mailboxProblems, suppressionProblem, withPreset } from './_prospect-forms.js';

const OUT = '/marketing/outbound';
const LIMIT = 50;

export function Mailboxes({ slug, overview, changed }) {
  const { product } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [adding, setAdding] = useState(false);
  const [checked, setChecked] = useState({});
  const state = useLoad(() => api.get(`${OUT}/mailboxes`, { product_slug: slug }), [slug]);
  const limits = overview.limits || {};
  const again = () => {
    state.reload(true);
    changed();
  };
  const check = async (m) => {
    const out = itemOf(await run(() => api.post(`${OUT}/mailboxes/${seg(m.id)}/verify`)));
    if (!out) return;
    setChecked((was) => ({ ...was, [m.id]: out.checks }));
    again();
  };
  const useProduct = async () => {
    if (await run(() => api.post(`${OUT}/mailboxes/product`, { product_slug: slug }), 'Prospects hear from the Mailbox of this product.'))
      again();
  };
  const remove = async (m) => {
    const yes = await confirm({
      title: `Disconnect ${m.email}?`,
      body: 'Its password is erased here and the sequences that send from it pause. E-mails already sent and their answers stay.',
      yes: 'Disconnect',
      danger: true,
    });
    if (yes && (await run(() => api.del(`${OUT}/mailboxes/${seg(m.id)}`), 'Disconnected.'))) again();
  };
  const buttons = (
    <>
      {!listOf(state.data).some((m) => m.carrier !== 'own_server') && (
        <button type="button" className="btn btn-sm" disabled={busy} onClick={useProduct}>
          Use the Mailbox of {product?.name}
        </button>
      )}
      <button type="button" className="btn btn-sm btn-primary" onClick={() => setAdding(true)}>
        <Icon name="plus" /> Connect a mailbox
      </button>
    </>
  );
  return (
    <>
      {asking}
      {adding && (
        <ConnectWindow
          presets={overview.mailbox_presets || []}
          slug={slug}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            again();
          }}
        />
      )}
      <Panel
        title="Mailboxes"
        hint={`E-mails go out from your own mailbox, at most ${limits.max_daily_per_mailbox || 50} a day each and never two within ${limits.min_gap_seconds || 90} seconds, so mail providers keep trusting your address.`}
        flush
        actions={buttons}
      >
        <Load
          state={state}
          isEmpty={(b) => !listOf(b).length}
          empty={
            <Empty icon="mail" title="No mailbox connected">
              Connect the address you want prospects to hear from. Nothing is sent until you start a sequence and approve its e-mails.
            </Empty>
          }
        >
          {(body) => (
            <ul className="ok-rows">
              {listOf(body).map((m) => {
                const word = MAILBOX_STATUSES[m.status] || { label: fmt.words(m.status), tone: 'muted' };
                const checks = checked[m.id];
                return (
                  <li key={m.id}>
                    <div className="ok-row">
                      <Icon name="mail" />
                      <span className="em-cell ok-row-words">
                        <span className="ok-row-title">{m.email}</span>
                        <span className="muted">
                          {[m.sender_name, `${Number(m.sent_today || 0)} of ${limits.max_daily_per_mailbox || 50} sent today`]
                            .filter(Boolean)
                            .join(', ')}
                        </span>
                        {m.last_error && <span className="ok-field-error">{m.last_error}</span>}
                        {checks && (
                          <span className="muted">
                            {['sending', 'reading']
                              .filter((k) => checks[k])
                              .map(
                                (k) => `${k === 'sending' ? 'Sending' : 'Reading answers'}: ${checks[k].ok ? 'works' : checks[k].message}`,
                              )
                              .join('. ')}
                          </span>
                        )}
                      </span>
                      <Badge tone={word.tone}>{word.label}</Badge>
                      <button type="button" className="btn btn-sm" disabled={busy} onClick={() => check(m)}>
                        Check again
                      </button>
                      <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => remove(m)}>
                        Disconnect
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Load>
      </Panel>
    </>
  );
}

function ConnectWindow({ presets, slug, onClose, onSaved }) {
  const { run, busy } = useAct();
  const [form, setForm] = useState(() => emptyMailboxForm(presets[0]));
  const [problems, setProblems] = useState({});
  const preset = presets.find((p) => p.id === form.preset);
  const set = (key) => (value) => {
    setForm((was) => ({ ...was, [key]: value }));
    setProblems({});
  };
  const save = async () => {
    const found = mailboxProblems(form);
    setProblems(found);
    if (Object.keys(found).length) return;
    if (await run(() => api.post(`${OUT}/mailboxes`, mailboxBody(form, { productSlug: slug })), 'Mailbox connected.')) onSaved();
  };
  return (
    <Modal title="Connect a mailbox" hint="It is checked before it is saved." onClose={onClose} onSubmit={save} yes="Connect" busy={busy}>
      <div className="ok-form">
        <Pick
          label="Mail service"
          value={form.preset}
          onChange={(id) =>
            setForm((was) =>
              withPreset(
                was,
                presets.find((p) => p.id === id),
              ),
            )
          }
          options={[
            ...presets.map((p) => [p.id, p.label]),
            ...(presets.some((p) => p.id === 'custom') ? [] : [['custom', 'Another server']]),
          ]}
        />
        <Text label="E-mail address" type="email" value={form.email} onChange={set('email')} error={problems.email} autoFocus />
        <Text
          label="App password"
          type="password"
          autoComplete="new-password"
          value={form.password}
          onChange={set('password')}
          error={problems.password}
          hint={preset?.password_help || 'A password made for this app, not the one you sign in with. It is never shown again.'}
        />
        {preset?.help_url && <Out href={preset.help_url}>How to make an app password</Out>}
        <Text label="Your name, as the reader sees it" value={form.sender_name} onChange={set('sender_name')} />
        {(form.preset === 'custom' || !preset?.smtp_host) && (
          <>
            <div className="ok-form-row">
              <Text label="Outgoing server" value={form.smtp_host} onChange={set('smtp_host')} error={problems.smtp_host} />
              <Text label="Its port" value={form.smtp_port} onChange={set('smtp_port')} />
            </div>
            <div className="ok-form-row">
              <Text label="Incoming server" value={form.imap_host} onChange={set('imap_host')} error={problems.imap_host} />
              <Text label="Its port" value={form.imap_port} onChange={set('imap_port')} />
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

export function Blocked() {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [value, setValue] = useState('');
  const [problem, setProblem] = useState(null);
  const [offset, setOffset] = useState(0);
  const state = useLoad(() => api.get(`${OUT}/suppressions`, { limit: LIMIT, offset }), [offset]);
  const add = async (e) => {
    e.preventDefault();
    const found = suppressionProblem(value);
    setProblem(found);
    if (found || !(await run(() => api.post(`${OUT}/suppressions`, { value: value.trim() }), 'Added to the list.'))) return;
    setValue('');
    state.reload(true);
  };
  const remove = async (row) => {
    const yes = await confirm({
      title: `Take ${row.value} off the list?`,
      body: 'Sequences will be able to write to this address again.',
      yes: 'Take off the list',
    });
    if (yes && (await run(() => api.del(`${OUT}/suppressions/${seg(row.id)}`), 'Taken off the list.'))) state.reload(true);
  };
  return (
    <Panel
      title="Do not contact"
      hint="No e-mail is written or sent to anyone on this list, in any sequence. A person who unsubscribes stays here for good."
      flush
    >
      {asking}
      <form className="em-bar em-inset" onSubmit={add}>
        <Text
          label="E-mail address or website"
          placeholder="name@company.com or company.com"
          value={value}
          error={problem}
          onChange={(v) => {
            setValue(v);
            setProblem(null);
          }}
        />
        <button type="submit" className="btn" disabled={busy || !value.trim()}>
          <Icon name="plus" /> Add to the list
        </button>
      </form>
      <Load
        state={state}
        isEmpty={(b) => !listOf(b).length && !offset}
        empty={
          <Empty icon="ban" title="Nobody is on the list">
            Anyone who unsubscribes or whose address does not exist is added here on their own.
          </Empty>
        }
      >
        {(body) => (
          <>
            <ul className="ok-rows">
              {listOf(body).map((row) => (
                <li key={row.id}>
                  <div className="ok-row">
                    <span className="em-cell ok-row-words">
                      <span className="ok-row-title">{row.value}</span>
                      <span className="muted">
                        {row.kind === 'domain' ? 'Everyone at this website. ' : ''}
                        {SUPPRESSION_REASONS[row.reason] || 'On the list'}, {fmt.date(row.created_at)}
                      </span>
                    </span>
                    {suppressionRemovable(row) && (
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Take ${row.value} off the list`}
                        disabled={busy}
                        onClick={() => remove(row)}
                      >
                        <Icon name="trash-2" />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            <Pager offset={offset} limit={LIMIT} shown={listOf(body).length} total={totalOf(body)} onOffset={setOffset} />
          </>
        )}
      </Load>
    </Panel>
  );
}
