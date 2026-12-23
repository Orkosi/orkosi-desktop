/**
 * _radar-mentions.jsx — everything the radar found, the newest first. Narrow it by state, place (with how many each
 * holds), tone or a word, or show only what is harmful; mark a mention reviewed, dismiss it or bring it back from
 * the row; open one for the whole picture (_radar-mention.jsx).
 *
 *   GET   /api/marketing/brand-radar/monitors/:id/mentions?source&sentiment&harmful&status&q&limit&offset
 *   PATCH /api/marketing/brand-radar/mentions/:id          `{ status: 'new'|'reviewed'|'dismissed' }`
 */
import { useEffect, useState } from 'react';
import { api, listOf, totalOf } from '../../api.js';
import { Empty, Icon, Load, Panel, SearchBox, Skeleton, Tabs, Toggle, fmt, useAct, useLoad } from '../../kit.jsx';
import OneMention from './_radar-mention.jsx';
import { firstScanWords } from './_radar-model.js';
import { MentionRows } from './_radar-rows.jsx';
import { STATES, TONES, placeWords } from './_radar-words.js';

const PAGE = 20;

/**
 * @param {{ monitor: any, places: Array<{ source: string, mentions: number }>, due: any, harmfulOnly: boolean,
 *   onHarmfulOnly: (on: boolean) => void, onChanged: () => void, lastScan: string|null }} props
 * `places`: the summary's `by_source`; `due`: firstScanDue(radar), while no scan of this radar ever finished;
 * `lastScan` changes when a scan ends: the rows are read again in place.
 */
export default function Mentions({ monitor, places = [], due = null, harmfulOnly, onHarmfulOnly, onChanged, lastScan }) {
  const [filter, setFilter] = useState({ status: 'open', source: '', sentiment: '', q: '' });
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState(null);
  const query = { status: filter.status, limit: PAGE, offset };
  for (const key of ['source', 'sentiment', 'q']) if (filter[key]) query[key] = filter[key];
  if (harmfulOnly) query.harmful = true;
  const read = useLoad(
    () => api.get(`/marketing/brand-radar/monitors/${monitor.id}/mentions`, query),
    [monitor.id, JSON.stringify(query), lastScan],
  );
  const { run, busy } = useAct();
  const total = totalOf(read.data) || 0;
  const narrowed = Boolean(filter.q) || Boolean(filter.source) || Boolean(filter.sentiment) || harmfulOnly || filter.status !== 'open';
  const pick = (key, value) => {
    setFilter({ ...filter, [key]: value });
    setOffset(0);
  };
  // the summary's "show only the harmful ones" narrows the list from outside: start from its first page
  useEffect(() => setOffset(0), [harmfulOnly]);
  const changed = () => {
    read.reload(true);
    onChanged();
  };
  const mark = async (m, status) => {
    const said = status === 'reviewed' ? 'Marked as reviewed.' : status === 'dismissed' ? 'Dismissed.' : 'Brought back.';
    if (await run(() => api.patch(`/marketing/brand-radar/mentions/${m.id}`, { status }), said)) changed();
  };
  // (not "no mentions" while nothing was ever read: what the first scan is doing, and how to start one)
  const first = due ? firstScanWords(due, due.nextAt ? fmt.time(due.nextAt) : null) : null;
  const empty = narrowed ? (
    <Empty icon="scan-search" title="Nothing matches">
      Change the search or the filters to see more.
    </Empty>
  ) : first ? (
    <Empty icon={due.busy ? 'loader-circle' : 'radar'} title={first.title}>
      {first.hint}
    </Empty>
  ) : (
    <Empty icon="scan-search" title="No mentions so far">
      When a scan finds your name or your website somewhere, it is listed here with its tone and whether it can hurt you.
    </Empty>
  );
  return (
    <>
      {open && <OneMention mention={open} onClose={() => setOpen(null)} onChanged={changed} />}
      <div className="se-bar">
        <Tabs items={STATES} value={filter.status} onChange={(v) => pick('status', v)} label="Which mentions" />
        <div className="se-inline">
          <Toggle checked={harmfulOnly} label="Only the harmful ones" onChange={(on) => onHarmfulOnly(on)} />
          <select
            className="input select select-sm"
            aria-label="Place"
            value={filter.source}
            onChange={(e) => pick('source', e.target.value)}
          >
            <option value="">Every place</option>
            {places.map((p) => (
              <option key={p.source} value={p.source}>
                {placeWords(p.source)} ({fmt.num(p.mentions)})
              </option>
            ))}
          </select>
          <select
            className="input select select-sm"
            aria-label="Tone"
            value={filter.sentiment}
            onChange={(e) => pick('sentiment', e.target.value)}
          >
            {TONES.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <SearchBox value={filter.q} onChange={(v) => pick('q', v)} placeholder="Search what was written" />
        </div>
      </div>
      <Panel title="Mentions" flush>
        <Load state={read} isEmpty={(b) => !listOf(b).length} empty={empty} skeleton={<Skeleton rows={5} cols={3} />}>
          {(body) => <MentionRows items={listOf(body)} busy={busy} onOpen={(m) => setOpen(m)} onStatus={mark} />}
        </Load>
      </Panel>
      {total > PAGE && (
        <div className="rd-pager">
          <button type="button" className="btn btn-sm" disabled={!offset} onClick={() => setOffset(Math.max(0, offset - PAGE))}>
            <Icon name="arrow-left" size={13} /> Newer
          </button>
          <button type="button" className="btn btn-sm" disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>
            Older <Icon name="arrow-right" size={13} />
          </button>
          <span className="muted">
            {fmt.num(offset + 1)} to {fmt.num(Math.min(offset + PAGE, total))} of {fmt.num(total)}
          </span>
        </div>
      )}
    </>
  );
}
