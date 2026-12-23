/**
 * _radar-mentions.jsx — the mentions the Brand radar found: filtered, opened one at a time with what was written
 * and who is behind the website, marked as read or dismissed, or handed to Orkosi as a task.
 *
 *   GET   /api/marketing/brand-radar/monitors/:id/mentions?source&sentiment&harmful&status&q&limit&offset
 *   GET   /api/marketing/brand-radar/mentions/:id          the mention with `site`, the website's public records
 *   PATCH /api/marketing/brand-radar/mentions/:id          `{ status: 'new'|'reviewed'|'dismissed' }`
 *   POST  /api/marketing/brand-radar/mentions/:id/task     `{ task_id, created }`
 */
import { useState } from 'react';
import { api, itemOf, listOf, totalOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Facts, Icon, Load, Modal, Out, Panel, Rows, SearchBox, Tabs, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { SENTIMENT_TONE, STATES, TONES, harmOf, placeWords, riskOf } from './_radar-words.js';

const PAGE = 25;
const LEVEL = { ok: 'ok', good: 'ok', info: 'muted', warn: 'warn', warning: 'warn', bad: 'bad', danger: 'bad' };

/** What a website's public records say: the risk and each sign it was read from. */
export function SiteReading({ site }) {
  const [tone, words, about] = riskOf(site?.risk);
  return (
    <div className="ok-stack">
      <div className="se-inline">
        <Badge tone={tone}>{words}</Badge>
        <strong>{site?.domain}</strong>
        <span className="muted">{about}</span>
      </div>
      {site?.signals?.length > 0 && (
        <ul className="se-signals">
          {site.signals.map((s) => (
            <li key={s.text} className={`is-${LEVEL[s.level] || 'muted'}`}>
              <Icon
                name={LEVEL[s.level] === 'ok' ? 'check' : LEVEL[s.level] === 'muted' || !LEVEL[s.level] ? 'info' : 'circle-alert'}
                size={14}
              />
              {s.text}
            </li>
          ))}
        </ul>
      )}
      {site?.checked_at && <p className="se-note">Read {fmt.ago(site.checked_at)}.</p>}
    </div>
  );
}

function OneMention({ mention, onClose, onChanged }) {
  const { go } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  // (a website still being read answers `pending`: asked again until it is there)
  const read = useLoad(() => api.get(`/marketing/brand-radar/mentions/${mention.id}`), [mention.id], { every: 5000 });
  const m = { ...mention, ...itemOf(read.data) };
  const harm = harmOf(m);
  const lookalike = m.source === 'lookalike';
  const mark = async (status, words) => {
    if (!(await run(() => api.patch(`/marketing/brand-radar/mentions/${m.id}`, { status }), words))) return;
    onChanged();
    onClose();
  };
  const hand = async () => {
    const body = lookalike
      ? 'A task is made for your agents to check what the website shows, and to draft a report if it passes for you. The task is paid like any other.'
      : 'A task is made with the mention and what is known about the website, for your agents to draft an answer or a fix. The task is paid like any other.';
    if (!(await confirm({ title: 'Hand it to Orkosi?', body, yes: 'Make the task' }))) return;
    const out = itemOf(await run(() => api.post(`/marketing/brand-radar/mentions/${m.id}/task`, {}), 'The task is made.'));
    if (!out) return;
    onChanged();
    read.reload(true);
  };
  if (asking) return asking;
  return (
    <Modal
      title={m.title || m.source_domain}
      hint={lookalike ? 'A website named like yours, and who is behind it.' : 'What was written, and who is behind the website it is on.'}
      onClose={onClose}
      wide
      footer={
        <div className="row end">
          {m.status !== 'dismissed' && (
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => mark('dismissed', 'Dismissed.')}>
              Dismiss
            </button>
          )}
          {m.status !== 'reviewed' && (
            <button type="button" className="btn" disabled={busy} onClick={() => mark('reviewed', 'Marked as reviewed.')}>
              Mark as reviewed
            </button>
          )}
          {m.task_id ? (
            <button type="button" className="btn btn-primary" onClick={() => go('tasks', { task: m.task_id })}>
              Open the task
            </button>
          ) : (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={hand}>
              Hand it to Orkosi
            </button>
          )}
        </div>
      }
    >
      <div className="se-inline">
        {harm && <Badge tone={harm[0]}>{harm[1]}</Badge>}
        {m.sentiment && <Badge tone={SENTIMENT_TONE[m.sentiment]}>{fmt.words(m.sentiment)}</Badge>}
        <Badge>{placeWords(m.source)}</Badge>
        {m.url && <Out href={m.url}>{lookalike ? 'Open the website' : 'Open where it was written'}</Out>}
      </div>
      {m.summary && <p>{m.summary}</p>}
      {m.snippet && <blockquote className="se-quote">{m.snippet}</blockquote>}
      {lookalike ? (
        <p className="se-note">Open it with care: a website made to pass for yours may ask for a password.</p>
      ) : (
        m.classified_by === 'rules' && <p className="se-note">Read by word rules only: check the tone and the harm yourself.</p>
      )}
      <Facts
        items={[
          ['By', m.author_name || m.author_handle],
          [lookalike ? 'Registered' : 'Published', lookalike ? fmt.date(m.published_at) : fmt.time(m.published_at)],
          ['Found', fmt.time(m.found_at)],
          ['Found by looking for', m.matched_term],
        ]}
      />
      {m.site && !(m.site.pending && !m.site.checked_at) ? (
        <SiteReading site={m.site} />
      ) : (
        <p className="muted">{read.error ? read.error.message : `Reading who is behind ${m.source_domain || 'the website'}.`}</p>
      )}
    </Modal>
  );
}

export default function Mentions({ monitor, places, onChanged, lastScan }) {
  const [filter, setFilter] = useState({ status: 'open', source: '', sentiment: '', harmful: false, q: '' });
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState(null);
  const query = { status: filter.status, limit: PAGE, offset };
  for (const key of ['source', 'sentiment', 'q']) if (filter[key]) query[key] = filter[key];
  if (filter.harmful) query.harmful = true;
  const read = useLoad(
    () => api.get(`/marketing/brand-radar/monitors/${monitor.id}/mentions`, query),
    [monitor.id, JSON.stringify(query), lastScan],
  );
  const total = totalOf(read.data) || 0;
  const pick = (key, value) => {
    setFilter({ ...filter, [key]: value });
    setOffset(0);
  };
  return (
    <>
      {open && (
        <OneMention
          mention={open}
          onClose={() => setOpen(null)}
          onChanged={() => {
            read.reload(true);
            onChanged();
          }}
        />
      )}
      <div className="se-bar">
        <Tabs items={STATES} value={filter.status} onChange={(v) => pick('status', v)} label="Which mentions" />
        <div className="se-inline">
          <label className="se-inline">
            <input type="checkbox" checked={filter.harmful} onChange={(e) => pick('harmful', e.target.checked)} /> Harmful only
          </label>
          <select
            className="input select select-sm"
            aria-label="Place"
            value={filter.source}
            onChange={(e) => pick('source', e.target.value)}
          >
            <option value="">Every place</option>
            {places.map((s) => (
              <option key={s.id} value={s.id}>
                {placeWords(s.id)}
              </option>
            ))}
          </select>
          <select
            className="input select select-sm"
            aria-label="Tone"
            value={filter.sentiment}
            onChange={(e) => pick('sentiment', e.target.value)}
          >
            {TONES.map(([id, words]) => (
              <option key={id} value={id}>
                {words}
              </option>
            ))}
          </select>
          <SearchBox value={filter.q} onChange={(v) => pick('q', v)} placeholder="Search the mentions" />
        </div>
      </div>
      <Panel title="Mentions" flush>
        <Load
          state={read}
          isEmpty={(b) => !listOf(b).length}
          empty={
            <Empty icon="message-square" title="Nothing here">
              No mention matches. A scan reads the places you chose and adds what it finds.
            </Empty>
          }
        >
          {(body) => (
            <Rows
              onOpen={(row) => setOpen(listOf(body).find((m) => m.id === row.id))}
              items={listOf(body).map((m) => {
                const harm = harmOf(m);
                return {
                  id: m.id,
                  title: m.title || m.source_domain,
                  sub: [placeWords(m.source), m.source_domain, fmt.ago(m.published_at || m.found_at)].filter(Boolean).join(' · '),
                  icon: m.source === 'lookalike' ? 'globe' : 'message-square',
                  right: (
                    <span className="se-inline">
                      {m.status === 'new' && <Badge tone="info">New</Badge>}
                      {harm && <Badge tone={harm[0]}>{harm[1]}</Badge>}
                      {!harm && m.sentiment && <Badge tone={SENTIMENT_TONE[m.sentiment]}>{fmt.words(m.sentiment)}</Badge>}
                    </span>
                  ),
                };
              })}
            />
          )}
        </Load>
      </Panel>
      {total > PAGE && (
        <div className="se-inline">
          <button type="button" className="btn btn-sm" disabled={!offset} onClick={() => setOffset(Math.max(0, offset - PAGE))}>
            Newer
          </button>
          <button type="button" className="btn btn-sm" disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>
            Older
          </button>
          <span className="muted">
            {offset + 1} to {Math.min(offset + PAGE, total)} of {fmt.num(total)}
          </span>
        </div>
      )}
    </>
  );
}
