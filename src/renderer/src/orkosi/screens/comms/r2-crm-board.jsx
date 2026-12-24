/**
 * r2-crm-board.jsx: the pipeline as a board: the figures of the month, the open value per stage as bars, then one
 * column per stage with a card per open deal and what each column adds up to. The totals are the server's, computed
 * from the deals each time (never a stored figure), one amount per currency.
 *
 * A deal moves in three ways, all the same call (POST /deals/:id/stage): the two arrows on its card (each says where
 * it leads), dragging the card onto another column, and the stage choice on the deal's page. The card changes column
 * at once and the totals follow when the server answered; a refused move puts it back and says why. "Add" at the
 * foot of a column starts a deal in that stage. Route: GET /board (`pipeline`, `owner`).
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Empty, Icon, Load, Meter, Panel, Skeleton, Stats, fmt, useAct, useLoad } from '../../kit.jsx';
import { DealForm, amountOf, personName, plural, totalLine, valueOf } from './_crm-forms.jsx';
import { moveCard, moveTargets, stageBars, winRate } from './r2-crm-model.js';
import './r2-crm.css';

/** The three figures of the month and the win rate, from the board's buckets. */
function Figures({ b }) {
  const rate = winRate(b);
  const closed = (Number(b.won_this_month?.count) || 0) + (Number(b.lost_this_month?.count) || 0);
  // (a bucket with nothing in it shows a dash, never a word in the figure's place; its line under says why)
  const money = (bucket) => valueOf(bucket?.value) || (bucket?.count ? 'No amount' : null);
  return (
    <Stats
      items={[
        { label: 'Open', value: money(b.open), hint: totalLine(b.open) },
        {
          label: 'Won this month',
          value: money(b.won_this_month),
          hint: totalLine(b.won_this_month),
          tone: b.won_this_month?.count ? 'ok' : undefined,
        },
        { label: 'Lost this month', value: money(b.lost_this_month), hint: totalLine(b.lost_this_month) },
        {
          label: 'Win rate this month',
          value: rate === null ? null : `${rate}%`,
          hint: rate === null ? 'No deal closed yet' : `${plural(b.won_this_month.count, 'deal')} won of ${plural(closed, 'deal')} closed`,
          tone: rate === null ? undefined : rate >= 50 ? 'ok' : 'warn',
        },
      ]}
    />
  );
}

/** Where the open value sits: a bar per stage, a share of the biggest stage. */
function StageBars({ b }) {
  const { rows, top } = stageBars(b);
  if (!rows.length) return null;
  return (
    <Panel title="Open value by stage" hint="What the open deals of each stage add up to, in the currency that leads.">
      <div className="cb-stages" role="list" aria-label="Open value by stage">
        {rows.map((r) => (
          <div key={r.id} className="cb-stage" role="listitem" data-stage={r.id}>
            <span>{r.name}</span>
            {r.amount === null ? (
              <span className="muted">{r.count ? 'No amount' : 'No deals'}</span>
            ) : (
              <Meter value={r.amount} of={top} tone="info" />
            )}
            <span className="num">
              {r.amount === null ? plural(r.count, 'deal') : `${amountOf(r.amount, r.currency)} · ${plural(r.count, 'deal')}`}
              {r.more.length > 0 && ` + ${valueOf(r.more)}`}
            </span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function Card({ d, stages, busy, moving, onOpen, onMove }) {
  const { prev, next } = moveTargets(stages, d.stage?.id);
  return (
    <div
      className={moving ? 'cb-moving' : ''}
      draggable={!busy}
      onDragStart={(e) => e.dataTransfer.setData('text/deal', String(d.id))}
      data-deal={d.id}
      data-stage={d.stage?.id}
    >
      <button type="button" className="cm-card" onClick={() => onOpen({ type: 'deal', id: d.id })}>
        <strong>{d.title}</strong>
        <span>{amountOf(d.amount, d.currency)}</span>
        <span className="muted">{[d.account?.name, personName(d.person)].filter(Boolean).join(' · ')}</span>
        {d.expected_close_on && <span className="muted">Closes {fmt.date(d.expected_close_on)}</span>}
      </button>
      <div className="cb-card-foot">
        <button
          type="button"
          className="icon-btn"
          disabled={busy || !prev}
          aria-label={prev ? `Move ${d.title} back to ${prev.name}` : `${d.title} is in the first stage`}
          onClick={() => prev && onMove(d, prev)}
        >
          <Icon name="arrow-left" />
        </button>
        <button
          type="button"
          className="icon-btn"
          disabled={busy || !next}
          aria-label={next ? `Move ${d.title} on to ${next.name}` : `${d.title} is in the last stage`}
          onClick={() => next && onMove(d, next)}
        >
          <Icon name="arrow-right" />
        </button>
      </div>
    </div>
  );
}

export function Board({ base, home, pipeline, owner, onOpen, onChanged, version }) {
  const board = useLoad(
    () => api.get(`${base}/board`, { pipeline: pipeline?.id, owner: owner || undefined }),
    [base, pipeline?.id, owner, version],
  );
  const [over, setOver] = useState(null);
  const [moving, setMoving] = useState(null);
  const [adding, setAdding] = useState(null); // the stage a new deal starts in
  const { run, busy } = useAct();
  const stages = pipeline?.stages || [];
  const move = async (deal, stage) => {
    setOver(null);
    if (!stage || String(stage.id) === String(deal.stage?.id)) return;
    const before = board.data;
    setMoving(deal.id);
    board.setData((body) => ({ ...body, data: moveCard(itemOf(body), deal.id, stage.id) }));
    const ok = await run(
      () => api.post(`${base}/deals/${deal.id}/stage`, { stage_id: Number(stage.id) }),
      `${deal.title} moved to ${stage.name}.`,
    );
    setMoving(null);
    if (ok) {
      board.reload(true);
      onChanged?.();
    } else board.setData(before);
  };
  return (
    <Load
      state={board}
      skeleton={
        <>
          <Skeleton tiles={4} />
          <Skeleton rows={4} cols={4} />
        </>
      }
    >
      {(body) => {
        const b = itemOf(body);
        const none = !(Number(b.open?.count) || 0);
        return (
          <>
            <Figures b={b} />
            {none ? (
              <Empty
                icon="kanban"
                title={owner ? 'No open deal for this person' : 'No open deal yet'}
                action={
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => setAdding(stages[0] || null)}>
                    <Icon name="plus" /> New deal
                  </button>
                }
              >
                A deal is something you could sell to somebody. Create one and move it from stage to stage until it is won.
              </Empty>
            ) : (
              <>
                <StageBars b={b} />
                <div className="cm-board" role="list" aria-label={`Stages of ${b.pipeline?.name || 'the pipeline'}`}>
                  {b.columns.map((col) => (
                    <section
                      key={col.stage.id}
                      role="listitem"
                      className={`cm-col ${over === col.stage.id ? 'is-over' : ''}`}
                      aria-label={`${col.stage.name}: ${totalLine(col)}`}
                      data-column={col.stage.id}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setOver(col.stage.id);
                      }}
                      onDragLeave={() => setOver((was) => (was === col.stage.id ? null : was))}
                      onDrop={(e) => {
                        e.preventDefault();
                        const id = e.dataTransfer.getData('text/deal');
                        const deal = b.columns.flatMap((c) => c.deals).find((d) => String(d.id) === id);
                        if (deal) move(deal, col.stage);
                        else setOver(null);
                      }}
                    >
                      <header>
                        <strong>{col.stage.name}</strong>
                        <span className="muted">{fmt.num(col.count)}</span>
                      </header>
                      <span className="muted" data-column-total>
                        {totalLine(col)}
                      </span>
                      {col.deals.map((d) => (
                        <Card key={d.id} d={d} stages={stages} busy={busy} moving={moving === d.id} onOpen={onOpen} onMove={move} />
                      ))}
                      <button
                        type="button"
                        className="btn btn-sm cb-add"
                        aria-label={`Add a deal in ${col.stage.name}`}
                        onClick={() => setAdding(col.stage)}
                      >
                        <Icon name="plus" /> Add
                      </button>
                    </section>
                  ))}
                </div>
                {b.cards_capped && (
                  <p className="muted">
                    The board shows the most recent deals of each stage. The totals count every deal; Deals lists them all.
                  </p>
                )}
              </>
            )}
            {adding !== null && (
              <DealForm
                base={base}
                home={home}
                pipeline={pipeline}
                start={adding?.id ? { stage_id: adding.id } : {}}
                onClose={() => setAdding(null)}
                onDone={(row) => {
                  setAdding(null);
                  board.reload(true);
                  onChanged?.();
                  if (row?.id) onOpen({ type: 'deal', id: row.id });
                }}
              />
            )}
          </>
        );
      }}
    </Load>
  );
}
