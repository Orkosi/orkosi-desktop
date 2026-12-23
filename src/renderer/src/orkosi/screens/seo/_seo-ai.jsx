/**
 * _seo-ai.jsx — the AI visibility tab of SEO: what the AI assistants answer when a customer asks them, whether they
 * name the business or link to it, who they name instead, and the questions asked. Asking again spends for each
 * answer, so the button states how many answers and at most what they cost, the price is read again at the press,
 * and the server is told what the person agreed to (409 SEO_PRICE_CHANGED when it would ask more now).
 *
 *   GET    /api/marketing/seo/ai/sites/:id/summary?days=         scores, assistants, competitors, sources, `running`
 *   GET    /api/marketing/seo/ai/sites/:id/run                    `{ running: { status, total, done, started_at } | null }`
 *   GET|POST /api/marketing/seo/ai/sites/:id/prompts             the questions; `{ prompts: ['…'] }`
 *   GET    /api/marketing/seo/ai/sites/:id/prompts/suggestions   questions to start from
 *   PATCH|DELETE /api/marketing/seo/ai/sites/:id/prompts/:pid    `{ is_active }`
 *   GET    /api/marketing/seo/ai/sites/:id/prompts/:pid/runs     the answers themselves, with the pages they cite
 *   POST   /api/marketing/seo/ai/sites/:id/run                   `{ quoted_answers, quoted_credits }` → 202 (spends)
 *
 * The score is the share of answers that name the business, weighted by how much each assistant is used: a
 * percentage, as the website prints it.
 */
import { useEffect, useRef, useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { NetworkMark } from '../../NetworkMark.jsx';
import {
  Badge,
  Chart,
  Columns,
  Empty,
  Field,
  Icon,
  Load,
  Meter,
  Modal,
  Out,
  Panel,
  Prose,
  Skeleton,
  Stats,
  Table,
  Tabs,
  fmt,
  useAct,
  useConfirm,
  useLoad,
} from '../../kit.jsx';
import { RowButton, share, useSeoPrices } from './_parts.jsx';
import { PricedButton, usePaidAsk } from './_price.jsx';
import { priceGate } from './_price-words.js';
import './seo-b.css';

const DAYS = [
  { id: 7, label: '7 days' },
  { id: 30, label: '30 days' },
  { id: 90, label: '90 days' },
];
const ENGINES = {
  chatgpt: ['ChatGPT', 'openai'],
  perplexity: ['Perplexity', null],
  gemini: ['Gemini', 'google'],
  claude: ['Claude', null],
  google_ai_overview: ['Google AI Overview', 'google'],
  google_ai_mode: ['Google AI Mode', 'google'],
  copilot: ['Copilot', 'microsoft'],
};
const engineWords = (id) => ENGINES[id]?.[0] || fmt.words(id);

/** An assistant by its mark and its name; one without a mark of its own shows its first letter. */
export const Engine = ({ id }) => (
  <span className="se-engine">
    <NetworkMark id={ENGINES[id]?.[1] || id} size={14} />
    {engineWords(id)}
  </span>
);

/** Whether one answer named the business or linked to it. */
const Said = ({ run }) =>
  run.cited ? <Badge tone="ok">Links to you</Badge> : run.mentioned ? <Badge tone="info">Names you</Badge> : <Badge>Not named</Badge>;

/** The last answers of one question, one short word per assistant. */
const Latest = ({ latest }) => (
  <span className="se-inline">
    {latest.map((r) => (
      <Badge key={r.engine} tone={r.cited ? 'ok' : r.mentioned ? 'info' : 'muted'} status={r.engine}>
        {engineWords(r.engine)}: {r.cited ? 'linked' : r.mentioned ? 'named' : 'not named'}
      </Badge>
    ))}
  </span>
);

/** The answers to one question, newest first, as the assistants wrote them, and the pages they cite. */
function Answers({ base, prompt, onClose }) {
  const read = useLoad(() => api.get(`${base}/prompts/${prompt.id}/runs`, { limit: 20 }), [prompt.id]);
  return (
    <Modal title={prompt.prompt} hint="What each assistant answered." onClose={onClose} wide>
      <Load
        state={read}
        skeleton={<Skeleton lines={6} />}
        isEmpty={(b) => !listOf(b).length}
        empty={<p className="muted">Not asked yet.</p>}
      >
        {(body) =>
          listOf(body).map((r, n) => (
            <div key={`${r.engine}-${r.run_date}-${n}`} className="se-issue">
              <div className="se-issue-head">
                <Engine id={r.engine} />
                <Said run={r} />
                <span className="muted">{fmt.date(r.run_date)}</span>
              </div>
              {r.answer && <Prose text={r.answer} />}
              {(r.citations || []).length > 0 && (
                <p className="se-cites">
                  <span className="muted">Cites </span>
                  {r.citations.slice(0, 8).map((c) => {
                    const url = typeof c === 'string' ? c : c.url;
                    const words = typeof c === 'string' ? c.replace(/^https?:\/\//, '') : c.domain || c.title || url;
                    return (
                      <Out key={url} href={url}>
                        {words}
                      </Out>
                    );
                  })}
                </p>
              )}
            </div>
          ))
        }
      </Load>
    </Modal>
  );
}

function AddQuestions({ base, onClose, onAdded }) {
  const [text, setText] = useState('');
  const { run, busy } = useAct();
  const ideas = useLoad(() => api.get(`${base}/prompts/suggestions`), [base]);
  const lines = [
    ...new Set(
      text
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
  const short = lines.some((l) => l.length < 8);
  const add = async () => {
    if (!(await run(() => api.post(`${base}/prompts`, { prompts: lines }), 'Added.'))) return;
    onAdded();
    onClose();
  };
  return (
    <Modal
      title="Add questions"
      hint="What a customer would ask an assistant, one per line."
      onClose={onClose}
      onSubmit={add}
      yes="Add"
      busy={busy}
      disabled={!lines.length || short}
    >
      <Field label="Questions" error={short ? 'A question needs at least 8 letters.' : undefined}>
        <textarea
          className="input"
          rows={5}
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Where can I have brunch by the harbor?"
        />
      </Field>
      {listOf(ideas.data).length > 0 && (
        <div className="se-choices">
          <span className="muted">Suggested, press to add:</span>
          {listOf(ideas.data)
            .filter((q) => !lines.includes(q))
            .slice(0, 5)
            .map((q) => (
              <button
                key={q}
                type="button"
                className="btn btn-sm se-idea"
                onClick={() => setText(text.trim() ? `${text.trim()}\n${q}` : q)}
              >
                <Icon name="plus" /> {q}
              </button>
            ))}
        </div>
      )}
    </Modal>
  );
}

/** The run under way, read every 3 s only while it is; `onDone` when it ends, `onAnswer` as answers land. */
function useAsking(base, { onAnswer, onDone }) {
  const read = useLoad(() => api.get(`${base}/run`), [base]);
  const running = itemOf(read.data)?.running || null;
  const active = Boolean(running);
  const was = useRef(null);
  const tell = useRef({ onAnswer, onDone });
  tell.current = { onAnswer, onDone };
  const { reload, setData } = read;
  useEffect(() => {
    if (!active) return undefined;
    const timer = setInterval(() => document.hasFocus() && reload(true), 3000);
    return () => clearInterval(timer);
  }, [active, reload]);
  useEffect(() => {
    if (read.data === undefined) return;
    if (running && was.current && running.done !== was.current.done) tell.current.onAnswer();
    if (!running && was.current) tell.current.onDone();
    was.current = running;
  }, [running, read.data]);
  return { running, take: (answer) => setData({ data: { running: answer?.running || null } }) };
}

/** The run under way: how far it is, since when. */
const Asking = ({ running }) => (
  <div className="se-run" role="status" data-state="running">
    <p>
      <Icon name="loader-circle" className="spin" /> Asking the assistants: {fmt.num(running.done)} of {fmt.num(running.total)} answers
      read.
      {running.started_at ? ` Started ${fmt.ago(running.started_at)}.` : ''}
    </p>
    <Meter value={running.done} of={running.total || 1} tone="ok" />
    <p className="muted">The answers appear below as they come. You are never charged above what the button stated.</p>
  </div>
);

export default function AiTab({ site }) {
  const { toast } = useOrkosi();
  const base = `/marketing/seo/ai/sites/${site.id}`;
  const prices = useSeoPrices(site.id);
  const paid = usePaidAsk(prices);
  const [days, setDays] = useState(30);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState(null);
  const [confirm, confirming] = useConfirm();
  const { run, busy } = useAct();
  const summary = useLoad(() => api.get(`${base}/summary`, { days }), [site.id, days]);
  const prompts = useLoad(() => api.get(`${base}/prompts`), [site.id]);
  const refresh = () => {
    prompts.reload(true);
    prices.reload(true);
  };
  const asking = useAsking(base, {
    onAnswer: () => prompts.reload(true),
    onDone: () => {
      summary.reload(true);
      refresh();
    },
  });
  const price = prices.action('ai_ask');
  const nothing = priceGate(price) === 'priced' && !price.count;

  const askNow = async () => {
    // the price is read again at the press: the quote sent is what THIS press stated, never one read earlier
    const fresh = await prices.reload();
    const now = fresh?.actions?.ai_ask || null;
    const yes = await paid.ask({
      title: 'Ask the assistants now?',
      yes: 'Ask now',
      price: priceGate(now) === 'priced' ? now : null,
      balance: fresh ? (fresh.balance_credits ?? null) : null,
      effects: now?.count
        ? [
            `Each active question is asked to each assistant: ${fmt.num(now.count)} answers`,
            'The answers are kept and appear below as they come',
          ]
        : [],
    });
    if (!yes) return;
    const out = await run(() => api.post(`${base}/run`, { quoted_answers: now.count, quoted_credits: now.credits }));
    if (!out) return;
    const got = itemOf(out) || out;
    toast(got.joined ? 'The assistants are already being asked; you joined that run.' : 'The assistants are being asked.', 'ok');
    asking.take(got);
  };
  const setActive = async (p, on) => {
    if (await run(() => api.patch(`${base}/prompts/${p.id}`, { is_active: on }), on ? 'Asked from now on.' : 'No longer asked.')) refresh();
  };
  const remove = async (p) => {
    const yes = await confirm({
      title: 'Remove this question?',
      body: 'Its answers so far are removed with it.',
      yes: 'Remove',
      danger: true,
    });
    if (yes && (await run(() => api.del(`${base}/prompts/${p.id}`), 'Question removed.'))) refresh();
  };

  const s = itemOf(summary.data);
  return (
    <div className="ok-stack">
      {paid.asking}
      {confirming}
      {adding && <AddQuestions base={base} onClose={() => setAdding(false)} onAdded={refresh} />}
      {open && <Answers base={base} prompt={open} onClose={() => setOpen(null)} />}
      <Panel
        title="What the AI assistants say"
        hint="Of the answers to your questions, how many name the business and how many link to it."
        actions={
          <>
            <Tabs items={DAYS} value={days} onChange={setDays} label="Period" />
            <PricedButton
              prices={prices}
              price={price}
              label={asking.running ? 'Asking now' : 'Ask now'}
              icon="bot"
              primary
              bare={Boolean(asking.running)}
              disabled={busy || Boolean(asking.running) || nothing}
              title={nothing ? 'Add a question first: there is nothing to ask.' : undefined}
              onPress={askNow}
            />
          </>
        }
      >
        {asking.running && <Asking running={asking.running} />}
        <Load
          state={summary}
          skeleton={<Skeleton tiles={4} />}
          isEmpty={(b) => !itemOf(b)?.answers}
          empty={
            <Empty icon="bot" title={asking.running ? 'The first answers are on their way' : 'Not asked yet'}>
              {nothing
                ? 'Add the questions your customers would ask an assistant, then ask the assistants.'
                : 'Nothing is asked until you press Ask now: the button states how many answers and at most what they cost.'}
            </Empty>
          }
        >
          {(body) => {
            const d = itemOf(body);
            return (
              <>
                <Stats
                  items={[
                    { label: 'Visibility score', value: share(d.score), hint: 'names you, weighted by how much each assistant is used' },
                    { label: 'Names you', value: share(d.mention_rate) },
                    { label: 'Links to you', value: share(d.citation_rate) },
                    { label: 'Answers read', value: fmt.num(d.answers) },
                  ]}
                />
                {d.trend?.length > 1 && (
                  <Chart
                    label="How often you are named"
                    format={(v) => fmt.pct(v, true)}
                    series={[{ label: 'Names you', points: d.trend.map((t) => ({ x: t.date, y: t.mention_rate })) }]}
                  />
                )}
              </>
            );
          }}
        </Load>
      </Panel>
      {s?.answers > 0 && (
        <Columns>
          <Panel title="By assistant" flush>
            <Table
              label="By assistant"
              rows={s.engines}
              keyOf={(e) => e.engine}
              cols={[
                { key: 'engine', label: 'Assistant', render: (e) => <Engine id={e.engine} /> },
                { key: 'answers', label: 'Answers', align: 'right', render: (e) => fmt.num(e.answers) },
                { key: 'mention_rate', label: 'Names you', align: 'right', render: (e) => share(e.mention_rate) },
                { key: 'citation_rate', label: 'Links to you', align: 'right', render: (e) => share(e.citation_rate) },
              ]}
            />
          </Panel>
          <Panel title="Who else is named" flush>
            <Table
              label="Who else is named"
              rows={s.competitors}
              keyOf={(c) => c.domain}
              empty="Add competitors to see how often they are named."
              cols={[
                { key: 'domain', label: 'Competitor', render: (c) => c.brand_name || c.domain },
                { key: 'mention_rate', label: 'Named', align: 'right', render: (c) => share(c.mention_rate) },
                { key: 'citation_rate', label: 'Linked', align: 'right', render: (c) => share(c.citation_rate) },
              ]}
            />
          </Panel>
          <Panel title="Where the answers come from" flush>
            <Table
              label="Where the answers come from"
              rows={s.sources}
              keyOf={(x) => x.domain}
              empty="The answers named no website."
              cols={[
                {
                  key: 'domain',
                  label: 'Website',
                  render: (x) => (
                    <span className="se-inline">
                      {x.domain} {x.own && <Badge tone="ok">Yours</Badge>}
                    </span>
                  ),
                },
                { key: 'share_pct', label: 'Of the answers', align: 'right', render: (x) => share(x.share_pct) },
              ]}
            />
          </Panel>
        </Columns>
      )}
      <Panel
        title="Questions"
        hint="Press one to read the answers."
        flush
        actions={
          <button type="button" className="btn btn-sm" onClick={() => setAdding(true)}>
            <Icon name="plus" /> Add questions
          </button>
        }
      >
        <Load
          state={prompts}
          skeleton={<Skeleton rows={4} cols={4} />}
          isEmpty={(b) => !listOf(b).length}
          empty={
            <Empty
              icon="message-square"
              title="No question yet"
              action={
                <button type="button" className="btn btn-sm btn-primary" onClick={() => setAdding(true)}>
                  <Icon name="plus" /> Add questions
                </button>
              }
            >
              Add what a customer would ask an assistant when looking for a business like yours.
            </Empty>
          }
        >
          {(body) => (
            <Table
              label="Questions"
              rows={listOf(body)}
              onRow={setOpen}
              cols={[
                { key: 'prompt', label: 'Question', render: (p) => <span className="se-wrap">{p.prompt}</span> },
                {
                  key: 'latest',
                  label: 'Last answers',
                  render: (p) => (p.latest?.length ? <Latest latest={p.latest} /> : <span className="muted">Not asked yet</span>),
                },
                { key: 'last_run_at', label: 'Asked', render: (p) => (p.last_run_at ? fmt.ago(p.last_run_at) : '') },
                {
                  key: 'x',
                  label: '',
                  align: 'right',
                  render: (p) => (
                    <>
                      {!p.is_active && <Badge>Paused</Badge>}
                      <RowButton
                        icon={p.is_active ? 'pause' : 'play'}
                        label={p.is_active ? 'Stop asking it' : 'Ask it again'}
                        disabled={busy}
                        onClick={() => setActive(p, !p.is_active)}
                      />
                      <RowButton icon="trash-2" label="Remove the question" disabled={busy} onClick={() => remove(p)} />
                    </>
                  ),
                },
              ]}
            />
          )}
        </Load>
      </Panel>
    </div>
  );
}
