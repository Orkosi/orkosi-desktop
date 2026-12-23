/**
 * Home › Journey — the road from an idea to the first money: its four waves and their steps, the rank reached, the
 * features being set up, and the roadmap whose milestones the owner ticks.
 *
 *   GET  /api/customer-apps/:appId/journey     { data: { waves, done, total, percent, xp, xp_total, rank, ranks, next, features } }
 *   GET  /api/customer-apps/:appId/roadmap     { data: { stages: [{ key, title, state, milestones }], next_milestone, done, total } }
 *   POST …/roadmap/milestones/:key/tick { note }, POST …/roadmap/milestones/:key/untick     (both answer the roadmap)
 */
import { useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Columns, Field, Icon, Load, Meter, Modal, Page, Panel, Stats, fmt, useAct, useLoad } from '../../kit.jsx';
import { WithApp, useApp } from './_app.jsx';
import { FEATURES } from './_features.js';
import { Lines } from './_parts.jsx';
import { pageOf } from './_words.js';

export default function Journey() {
  const app = useApp();
  return (
    <Page>
      <WithApp
        app={app}
        none="The journey is read from a running product, and this one has no hosting yet. It appears once the product is set up."
      >
        <Road key={app.base} base={app.base} />
      </WithApp>
    </Page>
  );
}

function Road({ base }) {
  const { go } = useOrkosi();
  const read = useLoad(() => api.get(`${base}/journey`), [base]);
  const open = (step) => {
    if (step.task_id) return () => go('tasks', { task: Number(step.task_id) });
    const page = pageOf(step.section);
    return page ? () => go(page) : undefined;
  };
  return (
    <>
      <Load state={read}>
        {(body) => {
          const j = itemOf(body) || {};
          const rank = j.rank || {};
          return (
            <>
              <Stats
                items={[
                  { label: 'Steps done', value: `${j.done || 0} of ${j.total || 0}`, hint: `${j.percent || 0}% of the way` },
                  {
                    label: 'Rank',
                    value: rank.title || 'None yet',
                    hint: rank.next ? `${rank.next.xp_needed} points to ${rank.next.title}` : 'The highest there is',
                  },
                  { label: 'Points', value: `${fmt.num(j.xp || 0)} of ${fmt.num(j.xp_total || 0)}` },
                ]}
              />
              {j.ranks?.length > 0 && (
                <ol className="hm-ranks" aria-label="Ranks">
                  {j.ranks.map((r) => (
                    <li key={r.id} className={r.reached ? 'is-reached' : ''} aria-current={r.id === rank.id ? 'step' : undefined}>
                      <Icon name={r.reached ? 'circle-check' : 'circle'} size={14} />
                      <span>{r.title}</span>
                      <span className="muted hm-small">{r.xp}</span>
                    </li>
                  ))}
                </ol>
              )}
              <div className="hm-waves">
                {(j.waves || []).map((wave) => (
                  <section key={wave.id} className={`hm-wave is-${wave.status}`} aria-label={wave.title}>
                    <header>
                      <h2>{wave.title}</h2>
                      <span className="muted hm-small">
                        {wave.done} of {wave.total}
                      </span>
                      <p className="muted">{wave.tagline}</p>
                    </header>
                    {(wave.steps || []).map((step) => (
                      <article key={step.key} className={`hm-step is-${step.status} ${j.next === step.key ? 'is-next' : ''}`}>
                        <Icon name={step.status === 'done' ? 'circle-check' : 'circle'} size={16} />
                        <div>
                          <strong>{step.title}</strong>
                          <p className="muted">{step.note || step.hint}</p>
                          {open(step) && (
                            <button type="button" className={`btn btn-sm ${j.next === step.key ? 'btn-primary' : ''}`} onClick={open(step)}>
                              {step.task_id ? 'See the task' : step.cta || 'Open'}
                            </button>
                          )}
                        </div>
                        <span className="muted hm-small">{step.xp}</span>
                      </article>
                    ))}
                  </section>
                ))}
              </div>
              {j.features?.features?.length > 0 && <Features read={j.features} />}
            </>
          );
        }}
      </Load>
      <Roadmap base={base} />
    </>
  );
}

/** Each feature of the plan with the steps that set it up, and the page where the next one is done. */
function Features({ read }) {
  const { go } = useOrkosi();
  const items = read.features.filter((f) => FEATURES[f.id]);
  return (
    <Panel title="Setting up your features" hint={read.total ? `${read.done} of ${read.total} steps done` : undefined}>
      <div className="hm-features">
        {items.map((f) => {
          const words = FEATURES[f.id];
          const next = f.known !== false && f.done < f.total ? words.steps[f.next] : null;
          const state =
            f.known === false
              ? ''
              : f.done >= f.total
                ? 'All set'
                : f.done
                  ? 'In progress'
                  : f.on_route === false
                    ? 'Not in your setup'
                    : 'Not started';
          return (
            <section key={f.id} aria-label={words.title}>
              <div className="row between">
                <strong>{words.title}</strong>
                <span className="muted hm-small">{state}</span>
              </div>
              {f.known !== false && <Meter value={f.done} of={f.total} tone="ok" />}
              <ul className="hm-points">
                {(f.steps || []).map((s) => (
                  <li key={s.id} className={s.done ? '' : 'muted'}>
                    <Icon name={s.done ? 'check' : 'circle'} size={12} /> <span>{words.steps[s.id]?.[0] || fmt.words(s.id)}</span>
                  </li>
                ))}
              </ul>
              <button type="button" className="btn btn-sm hm-start" onClick={() => go(next?.[2] || words.page)}>
                {next ? next[1] : 'Open'}
              </button>
            </section>
          );
        })}
      </div>
    </Panel>
  );
}

const STAGES = { done: ['Complete', 'ok'], complete: ['Complete', 'ok'], open: ['Current stage', 'info'], locked: ['Locked', 'muted'] };

function Roadmap({ base }) {
  const { go, role } = useOrkosi();
  const { run, busy } = useAct();
  const read = useLoad(() => api.get(`${base}/roadmap`), [base]);
  const [ticking, setTicking] = useState(null);
  const [note, setNote] = useState('');
  const canEdit = role !== 'viewer';
  const send = async (m, action, body) => {
    const words = action === 'tick' ? 'Ticked.' : 'It is open again.';
    const out = await run(() => api.post(`${base}/roadmap/milestones/${seg(m.key)}/${action}`, body), words);
    if (!out) return;
    read.setData(out);
    setTicking(null);
    setNote('');
  };
  const proof = (m) => {
    const e = m.evidence;
    if (m.automatic)
      return e?.known === false
        ? `Orkosi could not read this just now. ${e.fact || ''}`
        : e?.fact
          ? `Read by Orkosi: ${e.fact}`
          : 'Read by Orkosi from your product.';
    if (!m.done) return 'Yours to tick when it is done.';
    return `${e?.by === 'assistant' ? 'Ticked by the assistant' : 'Ticked by you'}${m.done_at ? ` on ${fmt.date(m.done_at)}` : ''}${e?.note ? `: ${e.note}` : '.'}`;
  };
  const right = (stage, m) => {
    const page = pageOf(m.hub_section);
    return (
      <>
        {!m.required && <span className="muted hm-small">Optional</span>}
        {!m.done && page && (
          <button type="button" className="btn btn-sm" onClick={() => go(page)}>
            Open
          </button>
        )}
        {canEdit && !m.automatic && !m.done && stage.state !== 'locked' && (
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setTicking(m)}>
            Tick it
          </button>
        )}
        {canEdit && !m.automatic && m.done && (
          <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => send(m, 'untick', {})}>
            Undo
          </button>
        )}
      </>
    );
  };
  return (
    <Load
      state={read}
      isEmpty={(b) => !itemOf(b)?.stages?.length}
      empty={<Panel title="Roadmap">The roadmap has no stages right now.</Panel>}
    >
      {(body) => {
        const map = itemOf(body);
        const next = map.next_milestone;
        return (
          <>
            <div>
              <h2 className="hm-head">Roadmap</h2>
              <p className="muted">
                {map.done || 0} of {map.total || 0} done.
                {map.complete ? ' Every stage is complete.' : next ? ` Next: ${next.title}${next.stage ? ` (${next.stage})` : ''}.` : ''}
              </p>
            </div>
            <Columns>
              {map.stages.map((stage) => {
                const [word, tone] = STAGES[stage.state] || STAGES.locked;
                return (
                  <Panel key={stage.key} title={stage.title} hint={stage.description} actions={<Badge tone={tone}>{word}</Badge>} flush>
                    {stage.state === 'locked' && stage.unlocks_when && <p className="muted hm-pad">{stage.unlocks_when}</p>}
                    <Lines
                      items={(stage.milestones || []).map((m) => ({
                        id: m.key,
                        icon: m.done ? 'circle-check' : 'circle',
                        title: m.title,
                        sub: `${m.description || ''} ${proof(m)}`.trim(),
                        right: right(stage, m),
                      }))}
                    />
                  </Panel>
                );
              })}
            </Columns>
            {ticking && (
              <Modal
                title={ticking.title}
                hint={ticking.description}
                onClose={() => setTicking(null)}
                onSubmit={() => send(ticking, 'tick', note.trim() ? { note: note.trim() } : {})}
                busy={busy}
                yes="It is done"
              >
                <Field label="A note (optional)" hint="What was done, for you and your team.">
                  <textarea className="input" rows={3} autoFocus value={note} onChange={(e) => setNote(e.target.value)} />
                </Field>
              </Modal>
            )}
          </>
        );
      }}
    </Load>
  );
}
