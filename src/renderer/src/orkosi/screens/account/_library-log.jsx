/**
 * _library-log.jsx — what each agent started, finished, decided or found, how far each has read, and a note to them.
 *
 *   GET  /api/customer-apps/:appId/agent-events          ?type&agent&before&limit   (page.next_cursor)
 *   GET  /api/customer-apps/:appId/agent-events/search   ?q → { events }
 *   GET  /api/customer-apps/:appId/agent-events/readers  { agents: [{ agent, source, events, acknowledged_through }], newest }
 *   POST /api/customer-apps/:appId/agent-events          { summary }
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { Badge, Empty, Facts, Field, Load, Panel, SearchBox, fmt, useAct, useLoad } from '../../kit.jsx';
import { Lines, More, Pick, countOf, useParts } from './_parts.jsx';
import { typeOf, writerOf } from './_library.js';

/** How far an agent has read, against the newest event. */
function readWords(reader, newest) {
  if (reader.acknowledged_through === null || reader.acknowledged_through === undefined) return 'Has not marked anything as read';
  const behind = Math.max(0, (Number(newest) || 0) - Number(reader.acknowledged_through));
  return behind ? `${countOf(behind, 'event')} behind` : 'Has read everything';
}

export function Log({ base, canEdit }) {
  const [find, setFind] = useState('');
  const [agent, setAgent] = useState('');
  const [open, setOpen] = useState(null);
  const readers = useLoad(() => api.get(`${base}/agent-events/readers`), [base]);
  const who = itemOf(readers.data) || {};
  const q = find.trim();
  const type = typeOf(q.toLowerCase());
  const list = useParts(
    async (before) => {
      if (q && !type) return { rows: listOf(await api.get(`${base}/agent-events/search`, { q }), 'events'), next: null };
      const body = await api.get(`${base}/agent-events`, {
        type: type || undefined,
        agent: agent || undefined,
        before: before || undefined,
        limit: 50,
      });
      return { rows: listOf(body), next: body?.page?.has_more ? body.page.next_cursor : null };
    },
    [base, q, agent],
    { every: 30000 },
  );
  return (
    <>
      {canEdit && <LeaveNote base={base} onSent={list.reload} />}
      {(who.agents || []).length > 0 && (
        <Panel title="Who works on this product" hint="Each agent marks how far it has read, so it is told only what is new." flush>
          <Lines
            label="Agents"
            items={who.agents.map((a) => ({
              id: `${a.source}:${a.agent}`,
              icon: 'bot',
              title: writerOf(a),
              sub: `${countOf(a.events, 'event')}, last ${fmt.ago(a.last_posted_at)}`,
              right: readWords(a, who.newest),
            }))}
          />
        </Panel>
      )}
      <div className="ac-bar">
        <SearchBox value={find} onChange={setFind} placeholder="Search the events" />
        <Pick
          label="Agent"
          value={agent}
          onChange={setAgent}
          options={[{ value: '', label: 'Every agent' }, ...(who.agents || []).map((a) => ({ value: a.agent, label: writerOf(a) }))]}
        />
      </div>
      <Panel title="Events" hint="What each agent started, finished, decided or found, newest first." flush>
        <Load
          state={list.state}
          isEmpty={() => !list.rows.length}
          empty={
            q || agent ? (
              <Empty icon="search" title="No event matches">
                Try other words, or a type such as work.finished or decision.made.
              </Empty>
            ) : (
              <Empty icon="history" title="No events yet">
                When the assistant or an agent you connected works on this product, what it did appears here.
              </Empty>
            )
          }
        >
          {() => (
            <Lines
              label="Events, newest first"
              items={list.rows.map((e) => {
                const more = Object.entries(e.data || {}).filter(([, v]) => v !== null && typeof v !== 'object');
                const refs = (e.refs || []).map((r) => `${fmt.words(r.kind)} ${r.id}`).join(', ');
                const has = more.length > 0 || refs;
                return {
                  id: e.id,
                  icon: 'circle-dot',
                  title: e.summary || fmt.words(e.type.replace(/\./g, ' ')),
                  sub: writerOf(e),
                  right: (
                    <>
                      <Badge>{fmt.words(e.type.replace(/\./g, ' '))}</Badge>
                      <span title={fmt.time(e.recorded_at)}>{fmt.ago(e.recorded_at)}</span>
                    </>
                  ),
                  actions: has && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      aria-expanded={open === e.id}
                      onClick={() => setOpen(open === e.id ? null : e.id)}
                    >
                      Details
                    </button>
                  ),
                  children: open === e.id && <Facts items={[['About', refs], ...more.map(([k, v]) => [fmt.words(k), String(v)])]} />,
                };
              })}
            />
          )}
        </Load>
        <More list={list} label="Show older events" />
      </Panel>
    </>
  );
}

function LeaveNote({ base, onSent }) {
  const [words, setWords] = useState('');
  const { run, busy } = useAct();
  const send = async (event) => {
    event.preventDefault();
    if (!(await run(() => api.post(`${base}/agent-events`, { summary: words.trim() }), 'The note is on the log.'))) return;
    setWords('');
    onSent();
  };
  return (
    <Panel title="Leave a note for the agents">
      <form className="ac-stack" onSubmit={send}>
        <Field label="Note" hint="One or two sentences. Every agent that follows the log reads it the next time it looks.">
          <textarea className="input" rows={2} maxLength={500} value={words} onChange={(e) => setWords(e.target.value)} />
        </Field>
        <div className="row">
          <button type="submit" className="btn btn-primary" disabled={busy || !words.trim()}>
            Leave the note
          </button>
        </div>
      </form>
    </Panel>
  );
}
