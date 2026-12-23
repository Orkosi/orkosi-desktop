/**
 * _seo-keywords.jsx — the Keywords tab of SEO: the keywords the website is followed for, where each stands in the
 * results (now, before, best), how many look for it and how hard it is; add some, find new ones three ways, read
 * their search data, check the positions now, stop following one, and the chosen keyword over time with who is
 * ahead of it. Every press that spends states its price, reads it again at the press and asks first; a price that
 * was read for another count of keywords leaves the page and is read again.
 *
 *   GET    /api/marketing/seo/sites/:id/keywords            `{ items, total }`, followed ones first
 *   POST   /api/marketing/seo/sites/:id/keywords            `{ keywords: [...] }` → 201 with what was added
 *   POST   /api/marketing/seo/sites/:id/keywords/metrics    reads searches, difficulty and the trend of the followed ones (spends)
 *   GET|POST /api/marketing/seo/sites/:id/keywords/refresh  checks every followed keyword as a run in the background (spends);
 *                                                           `{ data: { run, joined } }`, followed every 3 s while it is active
 *   PATCH  /api/marketing/seo/keywords/:kwId                `{ is_tracking }`     DELETE removes it
 *   (the dialogs that find keywords are in _seo-kw-dialogs.jsx; the cells, the run and the detail in _seo-kw-parts.jsx)
 */
import { useEffect, useRef, useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Field, Icon, Load, Modal, Panel, Skeleton, Table, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { RowButton, creditWords, linesOf, numOr, useSeoPrices } from './_parts.jsx';
import { PricedButton, usePaidAsk } from './_price.jsx';
import { refreshWords } from './_seo-kw-model.js';
import { Discover, Ideas, Research } from './_seo-kw-dialogs.jsx';
import { DifficultyCell, OneKeyword, PositionCell, RefreshStatus, VolumeCell } from './_seo-kw-parts.jsx';

const plural = (n) => `${fmt.num(n)} keyword${n === 1 ? '' : 's'}`;

function AddKeywords({ site, onClose, onAdded }) {
  const [text, setText] = useState('');
  const { run, busy } = useAct();
  const words = linesOf(text);
  const add = async () => {
    const send = () => api.post(`/marketing/seo/sites/${site.id}/keywords`, { keywords: words });
    if (!(await run(send, `${plural(words.length)} added.`))) return;
    onAdded();
    onClose();
  };
  return (
    <Modal
      title="Add keywords"
      hint="One per line. Each is followed from the next check on."
      onClose={onClose}
      onSubmit={add}
      yes="Add"
      busy={busy}
      disabled={!words.length}
    >
      <Field label="Keywords">
        <textarea
          className="input"
          rows={6}
          value={text}
          autoFocus
          onChange={(e) => setText(e.target.value)}
          placeholder={'coffee near the harbor\nbest brunch in town'}
        />
      </Field>
    </Modal>
  );
}

/** The position check of this website: read when the tab opens, followed every 3 s only while one is going. */
function useRefreshRun(base, onProgress) {
  const [joined, setJoined] = useState(false);
  const read = useLoad(() => api.get(`${base}/refresh`), [base]);
  const run = itemOf(read.data)?.run || null;
  const active = Boolean(run?.active);
  const seen = useRef({ id: null, done: -1, active: false });
  const tell = useRef(onProgress);
  tell.current = onProgress;
  useEffect(() => {
    if (!active) return undefined;
    const timer = setInterval(() => document.hasFocus() && read.reload(true), 3000);
    return () => clearInterval(timer);
  }, [active, read]);
  useEffect(() => {
    if (!run) return;
    const was = seen.current;
    const moved = was.id === run.id && (run.done !== was.done || run.active !== was.active);
    seen.current = { id: run.id, done: run.done, active: run.active };
    if (moved) tell.current(run);
  }, [run]);
  const take = (answer) => {
    const d = itemOf(answer) || {};
    setJoined(Boolean(d.joined));
    read.setData(answer);
  };
  return { run, joined, active, take };
}

export default function KeywordsTab({ site, onChanged }) {
  const { toast, go } = useOrkosi();
  const [open, setOpen] = useState(null); // 'add' | 'discover' | 'research' | 'ideas'
  const [chosen, setChosen] = useState(null);
  const [confirm, confirming] = useConfirm();
  const { run, busy } = useAct();
  const prices = useSeoPrices(site.id);
  const paid = usePaidAsk(prices);
  const base = `/marketing/seo/sites/${site.id}/keywords`;
  const keywords = useLoad(() => api.get(base, { limit: 200 }), [site.id]);
  const rows = listOf(keywords.data);
  const tracked = rows.filter((k) => k.is_tracking !== false).length;
  const check = useRefreshRun(base, (r) => {
    keywords.reload(true);
    if (!r.active) prices.reload(true);
  });
  const rank = prices.action('rank_refresh');
  const starting = site.onboarding && !['done', 'failed'].includes(site.onboarding.status);

  // a keyword added, removed or no longer followed changes what a check costs: the prices on the page were read for
  // another count, so they leave the page and are read again (the buttons wait for the new ones)
  const before = useRef(null);
  useEffect(() => {
    if (keywords.loading) return;
    if (before.current !== null && before.current !== tracked) prices.recount();
    before.current = tracked;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the count of followed keywords decides a re-read
  }, [tracked, keywords.loading]);

  const changed = () => {
    keywords.reload(true);
    onChanged();
  };
  /** A press that spends: the price of this moment is read and asked with what the press does; only then it starts. */
  const spend = async (key, question, send) => {
    if (!(await paid.askAtPress({ pick: (p) => p.actions?.[key], ...question }))) return null;
    const out = await run(send);
    if (out) prices.reload();
    return out;
  };
  const checkNow = async () => {
    if (check.active) return;
    const out = await spend(
      'rank_refresh',
      {
        title: 'Check every position now?',
        effects: [
          `Each of the ${plural(tracked)} followed is looked up on Google once`,
          'It runs in the background; you can leave this page',
        ],
        yes: 'Check now',
      },
      () => api.post(`${base}/refresh`, {}),
    );
    if (out) check.take(out);
  };
  const metrics = async () => {
    const out = await spend(
      'keyword_metrics',
      {
        title: 'Update the search data?',
        effects: [`The monthly searches, the difficulty and the trend of the last year of the ${plural(tracked)} followed are read`],
        yes: 'Update',
      },
      () => api.post(`${base}/metrics`, {}),
    );
    if (!out) return;
    const d = itemOf(out) || {};
    toast(`Search data read for ${plural(d.updated ?? d.keywords ?? tracked)}.`, 'ok');
    keywords.reload(true);
  };
  const follow = async (kw, on) => {
    const send = () => api.patch(`/marketing/seo/keywords/${kw.id}`, { is_tracking: on });
    if (await run(send, on ? 'Followed again.' : 'No longer followed.')) changed();
  };
  const remove = async (kw) => {
    const body = 'Its positions so far are removed with it. This cannot be undone.';
    if (!(await confirm({ title: `Remove "${kw.keyword}"?`, body, yes: 'Remove', danger: true }))) return;
    if (!(await run(() => api.del(`/marketing/seo/keywords/${kw.id}`), 'Keyword removed.'))) return;
    if (chosen?.id === kw.id) setChosen(null);
    changed();
  };
  const found = () => {
    setOpen(null);
    changed();
  };
  const existing = rows.map((k) => k.keyword);

  return (
    <div className="ok-stack">
      {paid.asking}
      {confirming}
      {open === 'add' && <AddKeywords site={site} onClose={() => setOpen(null)} onAdded={changed} />}
      {open === 'discover' && <Discover site={site} existing={existing} onClose={() => setOpen(null)} onAdded={found} />}
      {open === 'research' && <Research site={site} existing={existing} onClose={() => setOpen(null)} onAdded={found} />}
      {open === 'ideas' && <Ideas site={site} onClose={() => setOpen(null)} onAdded={found} />}
      <Panel
        title={rows.length ? `Keywords (${fmt.num(rows.length)})` : 'Keywords'}
        flush
        actions={
          <>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setOpen('discover')}
              title="Suggest keywords from what the pages already say"
            >
              <Icon name="sparkles" /> Find from the website
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setOpen('research')}>
              <Icon name="search" /> Research
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setOpen('ideas')}
              title="Keyword ideas with measured searches, from a topic or a competitor's website"
            >
              <Icon name="lightbulb" /> Find ideas
            </button>
            <PricedButton
              prices={prices}
              price={prices.action('keyword_metrics')}
              label="Update search data"
              icon="trending-up"
              disabled={busy || !tracked}
              onPress={metrics}
              title="Read the monthly searches, the difficulty and the trend of the last year of the followed keywords."
            />
            <PricedButton
              prices={prices}
              price={rank}
              label={check.active ? 'Checking positions' : 'Check positions'}
              icon={check.active ? 'loader-circle' : 'refresh-cw'}
              bare={check.active}
              disabled={busy || check.active || !tracked}
              onPress={checkNow}
            />
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setOpen('add')}>
              <Icon name="plus" /> Add keywords
            </button>
          </>
        }
      >
        <p className="se-lead">{refreshWords(rank, creditWords(rank), tracked)} Nothing is charged for opening this page.</p>
        <RefreshStatus run={check.run} joined={check.joined} />
        <Load
          state={keywords}
          skeleton={<Skeleton rows={5} cols={6} />}
          isEmpty={(b) => listOf(b).length === 0}
          empty={
            starting ? (
              <Empty icon="loader-circle" title="Finding the searches to follow">
                The first analysis picks them from the website. You can add your own meanwhile.
              </Empty>
            ) : (
              <Empty
                icon="key-round"
                title="No keyword yet"
                action={
                  <div className="row">
                    <button type="button" className="btn btn-sm" onClick={() => setOpen('discover')}>
                      <Icon name="sparkles" /> Find from the website
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => setOpen('add')}>
                      <Icon name="plus" /> Add keywords
                    </button>
                  </div>
                }
              >
                Add the words people would search to find this website, or let Orkosi find them from its pages. Orkosi then checks where it
                stands for each.
              </Empty>
            )
          }
        >
          {() => (
            <Table
              label="Keywords"
              rows={rows}
              onRow={setChosen}
              cols={[
                {
                  key: 'keyword',
                  label: 'Keyword',
                  render: (kw) => (
                    <span className="se-inline">
                      <span>{kw.keyword}</span>
                      {!kw.is_tracking && <Badge>Not followed</Badge>}
                    </span>
                  ),
                },
                { key: 'search_volume', label: 'Searches a month', align: 'right', render: (kw) => <VolumeCell keyword={kw} /> },
                { key: 'difficulty', label: 'Difficulty', align: 'right', render: (kw) => <DifficultyCell keyword={kw} /> },
                { key: 'intent', label: 'Intent', render: (kw) => (kw.intent ? fmt.words(kw.intent) : '') },
                { key: 'position', label: 'Position', align: 'right', render: (kw) => <PositionCell keyword={kw} /> },
                {
                  key: 'best_position',
                  label: 'Best',
                  align: 'right',
                  render: (kw) => <span className="se-num">{numOr(kw.best_position)}</span>,
                },
                {
                  key: 'last_checked_at',
                  label: 'Checked',
                  render: (kw) => (kw.last_checked_at ? fmt.ago(kw.last_checked_at) : 'Not yet'),
                },
                {
                  key: 'actions',
                  label: '',
                  align: 'right',
                  render: (kw) => (
                    <>
                      <RowButton
                        icon="pencil"
                        label={`Write an article on ${kw.keyword}`}
                        onClick={() => go('blog', { write: { source: 'keyword', id: kw.id } })}
                      />
                      <RowButton
                        icon={kw.is_tracking ? 'pause' : 'play'}
                        label={`${kw.is_tracking ? 'Stop following' : 'Follow'} ${kw.keyword}`}
                        disabled={busy}
                        onClick={() => follow(kw, !kw.is_tracking)}
                      />
                      <RowButton icon="trash-2" label={`Remove ${kw.keyword}`} disabled={busy} onClick={() => remove(kw)} />
                    </>
                  ),
                },
              ]}
            />
          )}
        </Load>
      </Panel>
      {chosen && <OneKeyword key={chosen.id} keyword={chosen} />}
    </div>
  );
}
