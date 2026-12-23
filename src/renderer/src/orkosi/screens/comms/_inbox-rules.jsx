/**
 * _inbox-rules.jsx: rules that answer by themselves: what each one does in a sentence, on or off, what it did.
 * Routes (`/marketing/inbox/automations`): GET list, GET /options, POST, PATCH/DELETE /:id, GET /:id/runs.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Modal, Panel, Rows, Toggle, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { More, usePages } from './_parts.jsx';
import { INBOX } from './_threads.jsx';
import { RuleForm } from './_rule-form.jsx';
import { RUN, ruleWords, stepWords } from './_rule-words.js';

const BASE = `${INBOX}/automations`;

function Runs({ rule, onClose }) {
  const runs = usePages((page) => api.get(`${BASE}/${rule.id}/runs`, page), [rule.id]);
  return (
    <Modal title={`What "${rule.name}" did`} wide onClose={onClose}>
      <Load state={runs}>
        {() => (
          <>
            <Rows
              empty="It has not run yet."
              items={runs.rows.map((r) => ({
                id: r.id,
                title: r.event_summary || r.contact_name || 'Someone',
                sub: [
                  fmt.time(r.started_at),
                  r.keyword && `after "${r.keyword}"`,
                  (r.step_results || [])
                    .map(
                      (s) =>
                        `${stepWords(s.type, rule.trigger_type)}: ${s.status === 'done' ? 'done' : s.error || fmt.words(s.status).toLowerCase()}`,
                    )
                    .join(', '),
                  r.error,
                ]
                  .filter(Boolean)
                  .join(' · '),
                right: <Badge tone={RUN[r.status]?.[1]}>{RUN[r.status]?.[0] || fmt.words(r.status)}</Badge>,
              }))}
            />
            <More list={runs} />
          </>
        )}
      </Load>
    </Modal>
  );
}

export function Rules() {
  const { product } = useOrkosi();
  const rules = usePages((page) => api.get(BASE, { ...page, product_slug: product.slug }), [product.slug]);
  const options = useLoad(() => api.get(`${BASE}/options`), []);
  const channels = useLoad(() => api.get(`${INBOX}/channels`, { product_slug: product.slug }), [product.slug]);
  const [form, setForm] = useState(null);
  const [runs, setRuns] = useState(null);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const reload = () => rules.reload(true);
  const turn = async (rule, enabled) => {
    const send = (more) => api.patch(`${BASE}/${rule.id}`, { enabled, ...more });
    const done = enabled ? 'The rule is on.' : 'The rule is off.';
    const out = await run(async () => {
      try {
        return await send();
      } catch (err) {
        // (a rule that reaches many people is asked about once, in the server's words)
        if (err.code !== 'SITE_WIDE_STEP') throw err;
        return (await confirm({ title: 'Switch this rule on?', body: err.message, yes: 'Switch it on' }))
          ? send({ site_wide_ok: true })
          : false;
      }
    });
    if (out) {
      run(async () => {}, done);
      reload();
    }
  };
  return (
    <Load state={options}>
      {(body) => {
        const o = itemOf(body);
        const used = (r) =>
          rules.rows.some(
            (x) => x.trigger_type === r.trigger_type && x.steps.map((s) => s.type).join() === r.steps.map((s) => s.type).join(),
          );
        const ready = (o.business?.ready_made || []).filter((r) => !used(r));
        return (
          <>
            {asking}
            <Panel
              flush
              title="Rules"
              hint="Answers and actions that happen by themselves."
              actions={
                <button type="button" className="btn btn-sm btn-primary" onClick={() => setForm({})}>
                  <Icon name="plus" /> New rule
                </button>
              }
            >
              <Load
                state={rules}
                isEmpty={() => !rules.rows.length}
                empty={
                  <Empty icon="zap" title="No rule yet">
                    A rule answers a comment, a message or a missed call the moment it arrives.
                  </Empty>
                }
              >
                {() => (
                  <>
                    {rules.rows.map((r) => (
                      <div key={r.id} className="cm-rule">
                        <Toggle checked={r.enabled} label={r.name} hint={ruleWords(r, o)} disabled={busy} onChange={(on) => turn(r, on)} />
                        <span className="cm-actions">
                          <button type="button" className="btn btn-sm" onClick={() => setRuns(r)}>
                            What it did
                          </button>
                          <button type="button" className="btn btn-sm" onClick={() => setForm(r)}>
                            Edit
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label={`Delete ${r.name}`}
                            disabled={busy}
                            onClick={async () => {
                              if (
                                await confirm({
                                  title: `Delete "${r.name}"?`,
                                  body: 'It stops answering, and what it did is no longer listed.',
                                  yes: 'Delete',
                                  danger: true,
                                })
                              )
                                if (await run(() => api.del(`${BASE}/${r.id}`), 'Deleted.')) reload();
                            }}
                          >
                            <Icon name="trash-2" />
                          </button>
                        </span>
                      </div>
                    ))}
                    <More list={rules} />
                  </>
                )}
              </Load>
            </Panel>
            {ready.length > 0 && (
              <Panel flush title="Ready-made rules" hint="Switch one on as it is, and change it later if you like.">
                <Rows
                  items={ready.map((r) => ({
                    id: r.id,
                    title: r.name,
                    sub: r.description,
                    right: (
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busy}
                        onClick={async () => {
                          const made = await run(
                            () =>
                              api.post(BASE, {
                                name: r.name,
                                trigger_type: r.trigger_type,
                                trigger_config: {},
                                steps: r.steps,
                                limits: { once_per_contact: false, stop_on_reply: false },
                                enabled: true,
                                product_slug: product.slug,
                              }),
                            'The rule is on.',
                          );
                          if (made) reload();
                        }}
                      >
                        Switch it on
                      </button>
                    ),
                  }))}
                />
              </Panel>
            )}
            {form && <RuleForm rule={form} options={o} channels={itemOf(channels.data)} onClose={() => setForm(null)} onDone={reload} />}
            {runs && <Runs rule={runs} onClose={() => setRuns(null)} />}
          </>
        );
      }}
    </Load>
  );
}
