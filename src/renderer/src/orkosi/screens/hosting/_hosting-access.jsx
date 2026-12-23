/**
 * _hosting-access.jsx — who may open an environment: the maintenance page, and the addresses let in or kept out.
 *
 *   GET /api/customer-apps/:appId/hosting/access?env=
 *   PUT /api/customer-apps/:appId/hosting/access/maintenance   { env, enabled, title, message }
 *   PUT /api/customer-apps/:appId/hosting/access/ip-rules      { env, mode, rules, confirm_block_self }
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Badge, Field, Load, Modal, Panel, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Btn, Note, Pick } from './_parts.jsx';
import { envWord } from './_words.js';

const MODES = {
  off: ['Everyone', 'Anyone can open the site. The list is kept but not used.'],
  allow_only: ['Only the addresses on the list', 'Everyone else sees an "Access restricted" page.'],
  deny: ['Everyone except the addresses on the list', 'Listed addresses see an "Access restricted" page.'],
};

function Maintenance({ app, env, now, wait, onDone }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(now.title || now.default_title || '');
  const [message, setMessage] = useState(now.message || now.default_message || '');
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const send = async (enabled, done) => {
    if (
      await run(
        () =>
          api.put(`${app.hub}/hosting/access/maintenance`, { env, enabled, title: title.trim() || null, message: message.trim() || null }),
        done,
      )
    ) {
      setOpen(false);
      onDone();
    }
  };
  const stop = async () => {
    if (
      await confirm({
        title: 'End the maintenance?',
        body: `Visitors see your site again within ${wait} seconds.`,
        yes: 'Show the site again',
      })
    )
      send(false, 'Your site is shown again.');
  };
  return (
    <>
      {asking}
      <div className="ho-bar">
        <strong>Maintenance page</strong>
        <Badge tone={now.enabled ? 'warn' : 'muted'}>{now.enabled ? 'On' : 'Off'}</Badge>
        {now.enabled && now.since && <span className="muted">since {fmt.time(now.since)}</span>}
        <span className="ho-push" />
        {now.enabled ? (
          <Btn busy={busy} onClick={stop}>
            End the maintenance
          </Btn>
        ) : (
          <Btn busy={busy} onClick={() => setOpen(true)}>
            Show a maintenance page
          </Btn>
        )}
      </div>
      <p className="ho-sentence muted">
        {now.enabled
          ? `Visitors read: "${now.title || now.default_title}"`
          : 'While it is on, visitors read a short message instead of your site.'}
      </p>
      {open && (
        <Modal
          title={`Show a maintenance page on ${envWord(env)}?`}
          hint={`Every visitor reads this instead of your site, starting within ${wait} seconds, until you end it.`}
          onClose={() => setOpen(false)}
          onSubmit={() => send(true, 'Visitors now read the maintenance page.')}
          yes="Show it to visitors"
          busy={busy}
          danger
        >
          <Field label="Title">
            <input className="input" value={title} maxLength={now.title_max || 80} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label="Message">
            <textarea
              className="input"
              rows={3}
              value={message}
              maxLength={now.message_max || 500}
              onChange={(e) => setMessage(e.target.value)}
            />
          </Field>
        </Modal>
      )}
    </>
  );
}

function AddressRules({ app, env, data, onDone }) {
  const now = data.ip_rules;
  const [draft, setDraft] = useState(null); // { mode, rules } while it is being changed
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const setRule = (n, more) => setDraft((d) => ({ ...d, rules: d.rules.map((r, i) => (i === n ? { ...r, ...more } : r)) }));
  const save = async () => {
    const rules = draft.rules.map((r) => ({ cidr: r.cidr.trim(), note: r.note?.trim() || null })).filter((r) => r.cidr || r.note);
    const send = (more) => api.put(`${app.hub}/hosting/access/ip-rules`, { env, mode: draft.mode, rules, ...more });
    let out = await run(async () => {
      try {
        return await send();
      } catch (err) {
        if (err.code === 'WOULD_BLOCK_CALLER') return { self: err.message };
        throw err;
      }
    });
    // these rules would shut out the person writing them: said, and done only when they want exactly that
    if (out?.self) {
      if (!(await confirm({ title: 'This would keep you out too', body: out.self, yes: 'Save anyway', danger: true }))) return;
      out = await run(() => send({ confirm_block_self: true }));
    }
    if (out) {
      setDraft(null);
      onDone();
    }
  };
  return (
    <>
      <div className="ho-bar">
        <strong>Who can open the site</strong>
        <Badge tone={now.mode === 'off' ? 'muted' : 'warn'}>{MODES[now.mode]?.[0] || now.mode}</Badge>
        <span className="ho-push" />
        {data.can_manage && (
          <Btn
            onClick={() =>
              setDraft({ mode: now.mode, rules: now.rules.length ? now.rules.map((r) => ({ ...r })) : [{ cidr: '', note: '' }] })
            }
          >
            Change
          </Btn>
        )}
      </div>
      <p className="ho-sentence muted">
        {MODES[now.mode]?.[1]}
        {now.rules.length ? ` ${now.rules.length} on the list.` : ''}
      </p>
      {draft && !asking && (
        <Modal
          title={`Who can open ${envWord(env)}`}
          hint={`A change reaches visitors within ${data.effect_within_seconds} seconds.${data.caller?.ip ? ` Your own address is ${data.caller.ip}.` : ''}`}
          onClose={() => setDraft(null)}
          onSubmit={save}
          busy={busy}
          wide
        >
          <Field label="Visitors" hint={MODES[draft.mode][1]}>
            <Pick
              value={draft.mode}
              onChange={(mode) => setDraft({ ...draft, mode })}
              items={Object.entries(MODES).map(([id, [words]]) => [id, words])}
            />
          </Field>
          {draft.rules.map((rule, n) => (
            <div key={n} className="row">
              <input
                className="input mono"
                aria-label={`Address ${n + 1}`}
                placeholder="203.0.113.7 or 203.0.113.0/24"
                value={rule.cidr}
                onChange={(e) => setRule(n, { cidr: e.target.value })}
              />
              <input
                className="input"
                aria-label={`Note ${n + 1}`}
                placeholder="Who this is"
                maxLength={now.note_max}
                value={rule.note || ''}
                onChange={(e) => setRule(n, { note: e.target.value })}
              />
              <Btn
                icon="trash-2"
                kind="btn-ghost"
                aria-label={`Remove address ${n + 1}`}
                onClick={() => setDraft({ ...draft, rules: draft.rules.filter((_r, i) => i !== n) })}
              />
            </div>
          ))}
          <div className="row">
            <Btn
              icon="plus"
              disabled={draft.rules.length >= now.max_rules}
              onClick={() => setDraft({ ...draft, rules: [...draft.rules, { cidr: '', note: '' }] })}
            >
              Add an address
            </Btn>
            <span className="muted">Up to {now.max_rules}</span>
          </div>
        </Modal>
      )}
      {asking}
    </>
  );
}

export function Access({ app, env }) {
  const state = useLoad(async () => itemOf(await api.get(`${app.hub}/hosting/access`, { env })), [app.id, env]);
  return (
    <Panel title="Access" hint="Close the site for a while, or open it to some addresses only.">
      <Load state={state}>
        {(data) =>
          data.available === false ? (
            <Note>Access is not available for this environment yet: it has no running site at an address of its own.</Note>
          ) : (
            <div className="ok-stack">
              <div className="ok-stack">
                {data.can_manage ? (
                  <Maintenance
                    app={app}
                    env={env}
                    now={data.maintenance}
                    wait={data.effect_within_seconds}
                    onDone={() => state.reload(true)}
                  />
                ) : (
                  <p className="ho-sentence">Maintenance page: {data.maintenance.enabled ? 'on' : 'off'}</p>
                )}
              </div>
              <AddressRules app={app} env={env} data={data} onDone={() => state.reload(true)} />
            </div>
          )
        }
      </Load>
    </Panel>
  );
}
