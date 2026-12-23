/**
 * _seo-ai.jsx — the AI visibility tab of SEO: what the AI assistants answer when a customer asks them, whether they
 * name the business or link to it, who they name instead, and the questions asked. Asking again spends for each
 * answer, so it states how many answers and what they cost, and the server is told what the person agreed to.
 *
 *   GET    /api/marketing/seo/ai/sites/:id/summary?days=         scores, assistants, competitors, sources, `running`
 *   GET|POST /api/marketing/seo/ai/sites/:id/prompts             the questions; `{ prompts: ['…'] }`
 *   GET    /api/marketing/seo/ai/sites/:id/prompts/suggestions   questions to start from
 *   PATCH|DELETE /api/marketing/seo/ai/sites/:id/prompts/:pid    `{ is_active }`
 *   GET    /api/marketing/seo/ai/sites/:id/prompts/:pid/runs     the answers themselves
 *   POST   /api/marketing/seo/ai/sites/:id/run                   `{ quoted_answers, quoted_credits }` → 202 (spends)
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import {
  Badge,
  Chart,
  Columns,
  Empty,
  Field,
  Icon,
  Load,
  Modal,
  Panel,
  Prose,
  Stats,
  Table,
  Tabs,
  fmt,
  useAct,
  useLoad,
} from '../../kit.jsx';
import { RowButton, inBrackets, share, useSeoPrices, useSpend } from './_parts.jsx';

const DAYS = [
  { id: 7, label: '7 days' },
  { id: 30, label: '30 days' },
  { id: 90, label: '90 days' },
];
const ENGINES = {
  chatgpt: 'ChatGPT',
  perplexity: 'Perplexity',
  gemini: 'Gemini',
  claude: 'Claude',
  google_ai_overview: 'Google AI Overview',
  google_ai_mode: 'Google AI Mode',
  copilot: 'Copilot',
};
const engineWords = (id) => ENGINES[id] || fmt.words(id);

/** Whether one answer named the business or linked to it. */
const Said = ({ run }) =>
  run.cited ? <Badge tone="ok">Links to you</Badge> : run.mentioned ? <Badge tone="info">Names you</Badge> : <Badge>Not named</Badge>;

/** The answers to one question, newest first, as the assistants wrote them. */
function Answers({ base, prompt, onClose }) {
  const read = useLoad(() => api.get(`${base}/prompts/${prompt.id}/runs`, { limit: 20 }), [prompt.id]);
  return (
    <Modal title={prompt.prompt} hint="What each assistant answered." onClose={onClose} wide>
      <Load state={read} isEmpty={(b) => !listOf(b).length} empty={<p className="muted">Not asked yet.</p>}>
        {(body) =>
          listOf(body).map((r, n) => (
            <div key={`${r.engine}-${r.run_date}-${n}`} className="se-issue">
              <div className="se-issue-head">
                <strong>{engineWords(r.engine)}</strong>
                <Said run={r} />
                <span className="muted">{fmt.date(r.run_date)}</span>
              </div>
              {r.answer && <Prose text={r.answer} />}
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

export default function AiTab({ site }) {
  const { toast } = useOrkosi();
  const base = `/marketing/seo/ai/sites/${site.id}`;
  const prices = useSeoPrices(site.id);
  const [days, setDays] = useState(30);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState(null);
  const [ask, asking, confirm] = useSpend();
  const { run, busy } = useAct();
  const summary = useLoad(() => api.get(`${base}/summary`, { days }), [site.id, days], { every: 10000 });
  const prompts = useLoad(() => api.get(`${base}/prompts`), [site.id]);
  const price = prices.action('ai_ask');
  const running = itemOf(summary.data)?.running;
  const refresh = () => {
    prompts.reload(true);
    prices.reload(true);
  };

  const askNow = async () => {
    const body = `Orkosi asks the assistants your questions and reads ${fmt.num(price.count)} answers. You are never charged more than this.`;
    if (!(await ask({ title: 'Ask the assistants now?', body, yes: 'Ask now', price, balance: prices.balance }))) return;
    const quoted = { quoted_answers: price.count, quoted_credits: price.credits };
    if (!(await run(() => api.post(`${base}/run`, quoted)))) return;
    toast('The assistants are being asked. The answers appear here as they come.', 'ok');
    summary.reload(true);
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

  return (
    <div className="ok-stack">
      {asking}
      {adding && <AddQuestions base={base} onClose={() => setAdding(false)} onAdded={refresh} />}
      {open && <Answers base={base} prompt={open} onClose={() => setOpen(null)} />}
      <Panel
        title="What the AI assistants say"
        hint={running ? `Asking now: ${fmt.num(running.done)} of ${fmt.num(running.total)} answers read.` : undefined}
        actions={
          <>
            <Tabs items={DAYS} value={days} onChange={setDays} label="Period" />
            <button type="button" className="btn btn-sm btn-primary" disabled={busy || Boolean(running) || !price?.count} onClick={askNow}>
              <Icon name="bot" /> Ask now{inBrackets(price)}
            </button>
          </>
        }
      >
        <Load
          state={summary}
          isEmpty={(b) => !itemOf(b)?.answers}
          empty={
            <p className="muted">No answer in this period yet. Add the questions your customers would ask, then ask the assistants.</p>
          }
        >
          {(body) => {
            const s = itemOf(body);
            return (
              <>
                <Stats
                  items={[
                    { label: 'Score', value: fmt.num(s.score), hint: 'out of 100' },
                    { label: 'Names you', value: share(s.mention_rate) },
                    { label: 'Links to you', value: share(s.citation_rate) },
                    { label: 'Answers read', value: fmt.num(s.answers) },
                  ]}
                />
                {s.trend?.length > 1 && (
                  <Chart
                    label="How often you are named"
                    format={(v) => fmt.pct(v, true)}
                    series={[{ label: 'Names you', points: s.trend.map((t) => ({ x: t.date, y: t.mention_rate })) }]}
                  />
                )}
              </>
            );
          }}
        </Load>
      </Panel>
      {itemOf(summary.data)?.answers > 0 && (
        <Columns>
          <Panel title="By assistant" flush>
            <Table
              label="By assistant"
              rows={itemOf(summary.data).engines}
              keyOf={(e) => e.engine}
              cols={[
                { key: 'engine', label: 'Assistant', render: (e) => engineWords(e.engine) },
                { key: 'mention_rate', label: 'Names you', align: 'right', render: (e) => share(e.mention_rate) },
                { key: 'citation_rate', label: 'Links to you', align: 'right', render: (e) => share(e.citation_rate) },
              ]}
            />
          </Panel>
          <Panel title="Who else is named" flush>
            <Table
              label="Who else is named"
              rows={itemOf(summary.data).competitors}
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
              rows={itemOf(summary.data).sources}
              keyOf={(s) => s.domain}
              empty="The answers named no website."
              cols={[
                {
                  key: 'domain',
                  label: 'Website',
                  render: (s) => (
                    <span className="se-inline">
                      {s.domain} {s.own && <Badge tone="ok">Yours</Badge>}
                    </span>
                  ),
                },
                { key: 'share_pct', label: 'Of the answers', align: 'right', render: (s) => share(s.share_pct) },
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
          isEmpty={(b) => !listOf(b).length}
          empty={
            <Empty icon="message-square" title="No question yet">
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
                  render: (p) =>
                    p.latest?.length
                      ? `Named by ${p.latest.filter((r) => r.mentioned || r.cited).length} of ${p.latest.length}`
                      : 'Not asked yet',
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
