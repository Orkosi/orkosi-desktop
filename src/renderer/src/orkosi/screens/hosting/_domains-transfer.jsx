/**
 * _domains-transfer.jsx — moving a domain registered somewhere else to Orkosi: can it move and what it costs, the
 * code of the other registrar, and where each move is.
 *
 *   GET  /api/domain-transfers/entitlement       GET /api/domain-transfers
 *   POST /api/domain-transfers/check             { domain } nothing is charged
 *   POST /api/domain-transfers                   { domain, auth_code, contact, app_id, dns_mode, attach_confirmed, accepted_price_cents }
 *   POST /api/domain-transfers/:id/retry-code    { auth_code, accepted_price_cents }
 *   POST /api/domain-transfers/:id/switch-dns    POST /api/domain-transfers/:id/cancel
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Facts, Field, Icon, Load, Modal, Panel, Toggle, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Btn, Note, Pick, useAgain, useCanManage } from './_parts.jsx';
import { Contact, contactReady, startContact } from './_domains-contact.jsx';
import { RecordsToSet, Steps } from './_domains-connected.jsx';

const STATES = {
  requested: ['Requested', 'info'],
  awaiting_approval: ['Waiting for approval', 'warn'],
  transferring: ['Transferring', 'info'],
  completed: ['Done', 'ok'],
  failed: ['Failed', 'bad'],
  cancelled: ['Cancelled', 'muted'],
};
const DNS = {
  orkosi: ['Move the DNS to Orkosi', 'We copy the records we found first, so the website and e-mail keep answering.'],
  keep: ['Keep my current DNS', 'Only the registration moves. Every record stays exactly as it is.'],
};

/** What the check found: why it cannot move, or what moving it means. */
function Report({ report }) {
  const q = report.quote || {};
  if (report.blockers?.length)
    return (
      <Note tone={report.status === 'unknown' ? 'warn' : 'bad'}>
        <p>
          {report.status === 'unknown'
            ? `We could not confirm that ${report.domain} can be transferred.`
            : `${report.domain} cannot be transferred yet.`}
        </p>
        {report.blockers.map((b) => (
          <p key={b.code}>{b.message}</p>
        ))}
      </Note>
    );
  return (
    <>
      <Facts
        items={[
          ['Price', q.price_cents && fmt.money(q.price_cents)],
          [
            'It ends',
            report.current_expiry && report.expiry_after
              ? `${fmt.date(report.current_expiry)} becomes ${fmt.date(report.expiry_after)}`
              : 'One year is added',
          ],
          [
            'After that',
            q.renewal_price_cents ? `${fmt.money(q.renewal_price_cents)} a year, from your credits` : 'It renews from your credits',
          ],
          ['Kept now at', report.current_registrar],
        ]}
      />
      {report.dnssec === 'signed' && (
        <Note tone="warn">
          This domain is signed with DNSSEC. Its DNS cannot move while it is: keep your current DNS, or turn DNSSEC off at your registrar,
          wait a day and check again.
        </Note>
      )}
      {(report.warnings || []).map((w) => (
        <Note key={w.code} tone="warn">
          {w.message}
        </Note>
      ))}
      {report.records?.length > 0 && (
        <p className="ho-sentence muted">
          {report.records.length === 1 ? '1 DNS record was found and is' : `${report.records.length} DNS records were found and are`} copied
          before anything changes.
        </p>
      )}
    </>
  );
}

function Details({ app, report, busyCheck, onCheck, onClose, onStarted }) {
  const q = report.quote || {};
  const modes = report.dns?.modes || [];
  const [form, setForm] = useState({
    code: '',
    dns_mode: (modes.find((m) => m.allowed) || { mode: 'keep' }).mode,
    connect: true,
    replace: false,
    contact: startContact(report.contact_prefill),
  });
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const set = (more) => setForm((f) => ({ ...f, ...more }));
  const proven = report.ownership?.proven;
  const code = q.needs_auth_code !== false;
  const at = report.current_registrar || 'your current registrar';
  const start = async () => {
    const cost = fmt.money(q.price_cents);
    if (
      !(await confirm({
        title: `Transfer ${report.domain} for ${cost}?`,
        body: `${cost} is taken from your credits now and one year is added to the domain. If the registry refuses, your credits come back by themselves.`,
        yes: `Transfer for ${cost}`,
      }))
    )
      return;
    const out = await run(async () => {
      try {
        return await api.post('/domain-transfers', {
          domain: report.domain,
          auth_code: code ? form.code.trim() : null,
          contact: form.contact,
          app_id: form.connect ? app.id : null,
          dns_mode: form.dns_mode,
          attach_confirmed: form.connect && (!report.has_website || form.replace),
          accepted_price_cents: q.price_cents,
        });
      } catch (err) {
        set({ code: '' }); // the code is a secret: it is sent once and never kept here
        if (['PRICE_CHANGED', 'OWNERSHIP_REQUIRED'].includes(err.code)) onCheck();
        throw err;
      }
    }, 'The transfer has started.');
    if (out) onStarted();
  };
  if (asking) return asking;
  return (
    <Modal
      title={`Transfer ${report.domain}`}
      onClose={onClose}
      onSubmit={start}
      yes="Continue"
      busy={busy}
      disabled={!proven || (code && !form.code.trim()) || !contactReady(form.contact)}
      wide
    >
      <ol className="ho-list">
        <li>At {at}, turn off the lock on the domain (also called transfer lock).</li>
        {code && <li>Ask for the transfer code (also called EPP code or auth code).</li>}
        <li>Check that you can read the e-mail of the domain&apos;s owner: the approval is asked for there.</li>
      </ol>
      {proven ? (
        <Note icon="circle-check">
          {report.ownership.method === 'connected_domain'
            ? 'This domain is already connected and verified in your workspace.'
            : 'We found your TXT record: the domain is yours.'}
        </Note>
      ) : (
        <>
          <Note tone="warn">
            First, show that the domain is yours: add this TXT record where its DNS is managed today. It changes nothing for your website or
            e-mail, and nothing is charged until we can read it.
          </Note>
          <RecordsToSet records={report.ownership?.challenge ? [report.ownership.challenge] : []} />
          <div>
            <Btn icon="rotate-cw" busy={busyCheck} onClick={onCheck}>
              Check again
            </Btn>
          </div>
        </>
      )}
      {code && (
        <Field label="Transfer code" hint={`Exactly as ${at} gave it to you. We send it to the registry and do not keep it.`}>
          <input
            className="input mono"
            type="password"
            autoComplete="off"
            value={form.code}
            onChange={(e) => set({ code: e.target.value })}
          />
        </Field>
      )}
      {modes.length > 0 && (
        <Field label="The DNS afterwards" hint={DNS[form.dns_mode]?.[1]}>
          <Pick
            value={form.dns_mode}
            onChange={(dns_mode) => set({ dns_mode })}
            items={modes.filter((m) => m.allowed).map((m) => [m.mode, DNS[m.mode]?.[0] || m.mode])}
          />
        </Field>
      )}
      <Toggle
        label="Connect it to this product when the transfer is done"
        checked={form.connect}
        onChange={(connect) => set({ connect })}
      />
      {form.connect && report.has_website && (
        <Toggle
          label={`Replace the website that answers on ${report.domain} today`}
          hint="Off: your current website stays, and you connect the product later."
          checked={form.replace}
          onChange={(replace) => set({ replace })}
        />
      )}
      <Contact value={form.contact} onChange={(contact) => set({ contact })} />
    </Modal>
  );
}

function OneTransfer({ t, can, onChange }) {
  const [code, setCode] = useState('');
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const act = async (question, path, body, done) => {
    if (!(await confirm(question))) return;
    const out = await run(() => api.post(`/domain-transfers/${t.id}/${path}`, body), done);
    setCode('');
    if (out) onChange();
  };
  const [word, tone] = STATES[t.status] || [fmt.words(t.status), 'muted'];
  return (
    <section className="ho-box" aria-label={`Transfer of ${t.domain}`}>
      {asking}
      <div className="ho-bar">
        <strong>{t.domain}</strong>
        <Badge tone={tone}>{word}</Badge>
      </div>
      <Steps
        label={`Progress of the transfer of ${t.domain}`}
        failed={['failed', 'cancelled'].includes(t.status)}
        steps={(t.timeline || []).map((s) => ({
          key: s.key,
          label: s.label,
          done: s.state === 'done',
          active: ['current', 'failed'].includes(s.state),
        }))}
      />
      {t.next_step && <p className="ho-sentence">{t.next_step}</p>}
      {t.refunded_cents > 0 && <small>{fmt.money(t.refunded_cents)} went back to your credits.</small>}
      {t.refund_pending_cents > 0 && <small>{fmt.money(t.refund_pending_cents)} is on its way back to your credits.</small>}
      {can && t.can_retry_code && (
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            act(
              {
                title: 'Send the new code?',
                body: `The transfer of ${t.domain} is tried again. You are not charged twice for it.`,
                yes: 'Send it',
              },
              'retry-code',
              { auth_code: code.trim(), accepted_price_cents: t.price_cents },
              'The new code was sent to the registry.',
            );
          }}
        >
          <input
            className="input mono"
            type="password"
            autoComplete="off"
            aria-label="New transfer code"
            placeholder="New transfer code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <button type="submit" className="btn" disabled={busy || !code.trim()}>
            Send the new code
          </button>
        </form>
      )}
      {can && (t.can_switch_dns || t.can_cancel) && (
        <div className="row">
          {t.can_switch_dns && (
            <Btn
              busy={busy}
              onClick={() =>
                act(
                  {
                    title: 'Move the DNS to Orkosi?',
                    body: `The records we can find of ${t.domain} are copied here first, then Orkosi answers for the domain.`,
                    yes: 'Move the DNS',
                  },
                  'switch-dns',
                  {},
                  'The DNS is moving to Orkosi.',
                )
              }
            >
              Move the DNS to Orkosi
            </Btn>
          )}
          {t.can_cancel && (
            <Btn
              busy={busy}
              onClick={() =>
                act(
                  {
                    title: 'Cancel this transfer?',
                    body: `${t.domain} stays where it is and your credits come back.`,
                    yes: 'Cancel the transfer',
                    danger: true,
                  },
                  'cancel',
                  {},
                  'The transfer is cancelled.',
                )
              }
            >
              Cancel the transfer
            </Btn>
          )}
        </div>
      )}
    </section>
  );
}

export function Transfer({ app }) {
  const { go } = useOrkosi();
  const can = useCanManage();
  const may = useLoad(async () => itemOf(await api.get('/domain-transfers/entitlement')), []);
  const list = useLoad(async () => listOf(await api.get('/domain-transfers')), []);
  useAgain(
    list.reload,
    60_000,
    (list.data || []).some((t) => ['requested', 'awaiting_approval', 'transferring'].includes(t.status)),
  );
  const [domain, setDomain] = useState('');
  const [report, setReport] = useState(null);
  const [going, setGoing] = useState(false);
  const { run, busy } = useAct();
  const check = async (name) => {
    const out = await run(() => api.post('/domain-transfers/check', { domain: name }));
    if (out) setReport(itemOf(out));
  };
  return (
    <>
      <Panel
        title="Transfer a domain you own"
        hint="Move a domain registered somewhere else here: it renews from your credits and its DNS is managed in one place."
      >
        <Load state={may}>
          {(data) =>
            data.allowed ? (
              <div className="ok-stack">
                <form
                  className="row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (domain.trim() && !busy) check(domain.trim().toLowerCase());
                  }}
                >
                  <input
                    className="input"
                    aria-label="Domain to transfer"
                    value={domain}
                    placeholder="yourbrand.com"
                    onChange={(e) => setDomain(e.target.value)}
                  />
                  <button type="submit" className="btn btn-primary" disabled={busy || !domain.trim()}>
                    <Icon name={busy ? 'loader-circle' : 'search'} className={busy ? 'spin' : ''} /> Can it move?
                  </button>
                </form>
                <p className="ho-sentence muted">It takes a few seconds and costs nothing.</p>
                {report && <Report report={report} />}
                {report && !report.blockers?.length && can && (
                  <div>
                    <Btn icon="arrow-right" kind="btn-primary" onClick={() => setGoing(true)}>
                      Transfer {report.domain}
                    </Btn>
                  </div>
                )}
                {going && report && (
                  <Details
                    app={app}
                    report={report}
                    busyCheck={busy}
                    onCheck={() => check(report.domain)}
                    onClose={() => setGoing(false)}
                    onStarted={() => {
                      setGoing(false);
                      setReport(null);
                      setDomain('');
                      list.reload(true);
                    }}
                  />
                )}
              </div>
            ) : (
              <Note tone="warn">
                <p>{data.reason || 'Transferring a domain here needs a paid plan.'}</p>
                {data.code !== 'FEATURE_OFF' && (
                  <p>
                    <button type="button" className="ok-out" onClick={() => go('plan')}>
                      See the plans
                    </button>
                  </p>
                )}
              </Note>
            )
          }
        </Load>
      </Panel>
      <Load state={list}>
        {(rows) =>
          rows.length > 0 && (
            <Panel title="Your transfers">
              <div className="ok-stack">
                {rows.map((t) => (
                  <OneTransfer key={t.id} t={t} can={can} onChange={() => list.reload(true)} />
                ))}
              </div>
            </Panel>
          )
        }
      </Load>
    </>
  );
}
