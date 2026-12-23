/**
 * _seo-keywords.jsx — the Keywords tab of SEO: the keywords the website is followed for, where each stands in the
 * results (now, before, best), how many look for it and how hard it is; add some, find new ones, check the positions
 * now, stop following one, and the position of the chosen keyword over time with who is ahead of it.
 *
 *   GET    /api/marketing/seo/sites/:id/keywords            `{ items, total }`, followed ones first
 *   POST   /api/marketing/seo/sites/:id/keywords            `{ keywords: [...] }` → 201 with what was added
 *   POST   /api/marketing/seo/sites/:id/keywords/discover   finds and follows what the website should be found for (spends)
 *   POST   /api/marketing/seo/sites/:id/keywords/ideas      `{ seed }` → ideas with their searches a month (spends)
 *   GET|POST /api/marketing/seo/sites/:id/keywords/refresh  checks every followed keyword now (spends), and how far it is
 *   PATCH  /api/marketing/seo/keywords/:kwId                `{ is_tracking }`     DELETE removes it
 *   GET    /api/marketing/seo/keywords/:kwId/rankings       its checks: `{ date, position }`
 *   GET    /api/marketing/seo/keywords/:kwId/detail         who is in the results for it, as last read
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Chart, Columns, Empty, Field, Icon, Load, Modal, Panel, Table, fmt, useAct, useLoad } from '../../kit.jsx';
import { RowButton, deltaWords, inBrackets, linesOf, numOr, positionWords, useSeoPrices, useSpend } from './_parts.jsx';

const plural = (n) => `${fmt.num(n)} keyword${n === 1 ? '' : 's'}`;

function OneKeyword({ keyword }) {
  const ranks = useLoad(() => api.get(`/marketing/seo/keywords/${keyword.id}/rankings`), [keyword.id]);
  const detail = useLoad(() => api.get(`/marketing/seo/keywords/${keyword.id}/detail`), [keyword.id]);
  // (a check that did not find the website has no position: it is no point of the line, never a 0)
  const checks = listOf(ranks.data).filter((r) => r.position !== null && r.position !== undefined);
  return (
    <Columns>
      <Panel title={`"${keyword.keyword}" over time`} hint="The position at each check. Lower is better.">
        <Load state={ranks}>
          {() =>
            checks.length ? (
              <Chart
                label={`Position of ${keyword.keyword}`}
                series={[{ label: 'Position', points: checks.map((r) => ({ x: r.date, y: r.position })) }]}
                format={(v) => String(Math.round(v))}
              />
            ) : (
              <p className="muted">It was not found in the results at any check so far.</p>
            )
          }
        </Load>
      </Panel>
      <Panel title="Who is in the results" hint="As read at the last check." flush>
        <Load
          state={detail}
          isEmpty={(b) => !itemOf(b)?.top_results?.length}
          empty={<p className="ok-none muted">Not read yet. It is read when the positions are checked.</p>}
        >
          {(body) => (
            <Table
              label="Who is in the results"
              rows={itemOf(body).top_results.slice(0, 10)}
              keyOf={(r) => `${r.position}-${r.url}`}
              cols={[
                { key: 'position', label: 'Position', align: 'right', width: 80 },
                {
                  key: 'domain',
                  label: 'Website',
                  render: (r) => (
                    <span className="se-two">
                      <span className="se-inline">
                        {r.domain} {r.own && <Badge tone="ok">Yours</Badge>}
                      </span>
                      <span className="muted">{r.title}</span>
                    </span>
                  ),
                },
              ]}
            />
          )}
        </Load>
      </Panel>
    </Columns>
  );
}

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

/** Ideas around a word: read when asked (that is what is paid), then the ones chosen are followed. */
function Ideas({ site, prices, onClose, onAdded }) {
  const [seed, setSeed] = useState('');
  const [ideas, setIdeas] = useState(null);
  const [picked, setPicked] = useState([]);
  const { run, busy } = useAct();
  const find = async () => {
    const out = await run(() => api.post(`/marketing/seo/sites/${site.id}/keywords/ideas`, { seed: seed.trim() }));
    if (out) {
      setIdeas(listOf(out));
      setPicked([]);
    }
  };
  const follow = async () => {
    const send = () => api.post(`/marketing/seo/sites/${site.id}/keywords`, { keywords: picked, source: 'research' });
    if (!(await run(send, `${plural(picked.length)} added.`))) return;
    onAdded();
    onClose();
  };
  const toggle = (word) => setPicked(picked.includes(word) ? picked.filter((w) => w !== word) : [...picked, word]);
  return (
    <Modal
      title="Find keyword ideas"
      hint="What people search for around a word, with how many do each month."
      onClose={onClose}
      onSubmit={ideas ? follow : find}
      yes={ideas ? `Follow ${plural(picked.length)}` : `Find ideas${inBrackets(prices.action('keyword_ideas'))}`}
      busy={busy}
      disabled={ideas ? !picked.length : !seed.trim()}
      wide
    >
      {!ideas ? (
        <Field label="A word or a topic">
          <input className="input" autoFocus value={seed} onChange={(e) => setSeed(e.target.value)} placeholder="brunch" />
        </Field>
      ) : (
        <Table
          label="Ideas"
          rows={ideas}
          keyOf={(i) => i.keyword}
          empty="No idea was found around that word."
          cols={[
            {
              key: 'keyword',
              label: 'Keyword',
              render: (i) =>
                i.tracked ? (
                  <span className="se-inline">
                    {i.keyword} <Badge>Followed already</Badge>
                  </span>
                ) : (
                  <label className="se-inline">
                    <input type="checkbox" checked={picked.includes(i.keyword)} onChange={() => toggle(i.keyword)} /> {i.keyword}
                  </label>
                ),
            },
            { key: 'search_volume', label: 'Searches a month', align: 'right', render: (i) => numOr(i.search_volume, 'Not known') },
            { key: 'difficulty', label: 'Difficulty', align: 'right', render: (i) => numOr(i.difficulty, 'Not known') },
          ]}
        />
      )}
    </Modal>
  );
}

export default function KeywordsTab({ site, onChanged }) {
  const { toast } = useOrkosi();
  const [open, setOpen] = useState(null); // 'add' | 'ideas'
  const [chosen, setChosen] = useState(null);
  const [ask, asking, confirm] = useSpend();
  const { run, busy } = useAct();
  const prices = useSeoPrices(site.id);
  const base = `/marketing/seo/sites/${site.id}/keywords`;
  const keywords = useLoad(() => api.get(base, { limit: 200 }), [site.id], { every: 15000 });
  const check = useLoad(() => api.get(`${base}/refresh`), [site.id], { every: 8000 });
  const checking = itemOf(check.data)?.run;
  const rows = listOf(keywords.data);

  const changed = () => {
    keywords.reload(true);
    onChanged();
  };
  const spend = async (title, body, yes, key, send) => {
    if (!(await ask({ title, body, yes, price: prices.action(key), balance: prices.balance }))) return null;
    const out = await run(send);
    if (out) prices.reload(true);
    return out;
  };
  const discover = async () => {
    const out = await spend(
      'Find keywords for this website?',
      'Orkosi reads what the website is about and follows the searches it should be found for.',
      'Find keywords',
      'keyword_discover',
      () => api.post(`${base}/discover`, { track: true }),
    );
    if (!out) return;
    toast(`${plural(out.tracked ?? listOf(out).length)} found and followed.`, 'ok');
    changed();
  };
  const checkNow = async () => {
    const out = await spend(
      'Check every position now?',
      'Orkosi looks up each followed keyword on Google.',
      'Check now',
      'rank_refresh',
      () => api.post(`${base}/refresh`, {}),
    );
    if (!out) return;
    toast('The positions are being checked. They appear here as they are read.', 'ok');
    check.reload(true);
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

  return (
    <div className="ok-stack">
      {asking}
      {open === 'add' && <AddKeywords site={site} onClose={() => setOpen(null)} onAdded={changed} />}
      {open === 'ideas' && <Ideas site={site} prices={prices} onClose={() => setOpen(null)} onAdded={changed} />}
      <Panel
        title="Keywords"
        hint={
          checking?.active
            ? `Checking the positions: ${fmt.num(checking.done)} of ${fmt.num(checking.total)} done.`
            : 'Press one to see its position over time.'
        }
        flush
        actions={
          <>
            <button type="button" className="btn btn-sm" disabled={busy || checking?.active || !rows.length} onClick={checkNow}>
              <Icon name="refresh-cw" /> Check now{inBrackets(prices.action('rank_refresh'))}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setOpen('ideas')}>
              <Icon name="lightbulb" /> Ideas
            </button>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={discover}>
              <Icon name="sparkles" /> Find for me{inBrackets(prices.action('keyword_discover'))}
            </button>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setOpen('add')}>
              <Icon name="plus" /> Add keywords
            </button>
          </>
        }
      >
        <Load
          state={keywords}
          isEmpty={(b) => listOf(b).length === 0}
          empty={
            <Empty icon="key-round" title="No keyword yet">
              Add the words people would search to find this website, and Orkosi checks where it stands for each.
            </Empty>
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
                      {kw.intent && <span className="muted">{fmt.words(kw.intent)}</span>}
                    </span>
                  ),
                },
                {
                  key: 'position',
                  label: 'Position',
                  align: 'right',
                  render: (kw) => (
                    <>
                      {positionWords(kw)} {deltaWords(kw) && <span className="muted">({deltaWords(kw)})</span>}
                    </>
                  ),
                },
                { key: 'best_position', label: 'Best', align: 'right', render: (kw) => numOr(kw.best_position) },
                {
                  key: 'search_volume',
                  label: 'Searches a month',
                  align: 'right',
                  render: (kw) => numOr(kw.search_volume, 'Not read yet'),
                },
                { key: 'difficulty', label: 'Difficulty', align: 'right', render: (kw) => numOr(kw.difficulty) },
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
