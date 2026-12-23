/**
 * _blog-calendar.jsx — the blog as a month: what was published, what is scheduled, and where autopilot will put
 * its next articles (a projection, charged only when an article is really written). Press a day to list what is
 * on it; a scheduled article can be moved, a draft can be given a date.
 *
 *   GET  /api/marketing/blog/calendar?product_slug&from&to   `{ items, drafts, planned, autopilot }`
 *   POST /api/marketing/blog/:id/schedule                    `{ scheduled_at }`
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Empty, Icon, Failed, Panel, Skeleton, StatusBadge, fmt, useAct, useLoad } from '../../kit.jsx';
import {
  ORIGIN_WORDS,
  countKinds,
  dayFromKey,
  dayIsOpen,
  dayKey,
  daySummary,
  entriesByDay,
  monthDays,
  monthQuery,
  shiftMonth,
  whenOnDay,
} from './_blog-calendar.js';
import { useCreditWords } from './_blog-credits.js';
import { Schedule } from './_blog-dialogs.jsx';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const dayLabel = (key) => dayFromKey(key)?.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }) ?? '';
const monthLabel = (key) => dayFromKey(key)?.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) ?? '';
const clock = (at) => new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

function Legend({ counts }) {
  const rows = [
    ['published', `${counts.published} published`],
    ['scheduled', `${counts.scheduled} scheduled`],
    ['planned', `${counts.planned} planned by autopilot`],
  ];
  return (
    <ul className="bl-legend">
      {rows.map(([kind, text]) => (
        <li key={kind}>
          <span className={`bl-mark is-${kind}`} aria-hidden="true" />
          {text}
        </li>
      ))}
    </ul>
  );
}

function DayEntries({ entries, priceWords, onOpen, onMove }) {
  return (
    <ul className="bl-day-list">
      {entries.map((e) =>
        e.kind === 'planned' ? (
          <li key={e.id} className="bl-day-entry">
            <Icon name="bot" />
            <div className="bl-article-words">
              <span>Autopilot plans an article around {clock(e.at)}</span>
              <span className="muted">The topic is chosen when it is written. {priceWords} is charged then, not before.</span>
            </div>
          </li>
        ) : (
          <li key={e.id} className="bl-day-entry">
            <div className="bl-article-words">
              <div className="bl-article-title">
                <button type="button" onClick={() => onOpen(e.id)}>
                  {e.title}
                </button>
                <StatusBadge status={e.status} />
              </div>
              <span className="muted">
                {clock(e.at)}, {ORIGIN_WORDS[e.origin] || ORIGIN_WORDS.written}
              </span>
            </div>
            {e.status === 'scheduled' && (
              <button type="button" className="btn btn-sm" onClick={() => onMove(e)} aria-label={`Move: ${e.title}`}>
                <Icon name="calendar-days" /> Move
              </button>
            )}
          </li>
        ),
      )}
    </ul>
  );
}

export function CalendarTab({ onOpen, onNew }) {
  const { product } = useOrkosi();
  const credits = useCreditWords();
  const today = dayKey(new Date());
  const [date, setDate] = useState(today);
  const [scheduling, setScheduling] = useState(null); // { post, at, move }
  const monthKey = date.slice(0, 7);
  const read = useLoad(
    () => api.get('/marketing/blog/calendar', { product_slug: product.slug, ...monthQuery(date) }),
    [product.slug, monthKey],
  );
  const { run, busy } = useAct();
  const data = read.data === undefined ? null : itemOf(read.data) || {};
  const days = monthDays(date);
  const byDay = entriesByDay(data);
  const dayEntries = byDay.get(date) || [];
  const open = dayIsOpen(date);
  const drafts = data?.drafts || [];
  const price = data?.autopilot?.price_cents;

  const schedule = async (post, at) => {
    const ok = await run(
      () => api.post(`/marketing/blog/${post.id}/schedule`, { product_slug: product.slug, scheduled_at: at }),
      'Scheduled.',
    );
    if (ok) {
      setScheduling(null);
      read.reload(true);
    }
  };

  if (read.error) return <Failed error={read.error} onRetry={read.reload} />;
  return (
    <div className="ok-stack">
      {scheduling && (
        <Schedule
          at={scheduling.at}
          move={scheduling.move}
          title={scheduling.post.title}
          busy={busy}
          onClose={() => setScheduling(null)}
          onPick={(at) => schedule(scheduling.post, at)}
        />
      )}
      <Panel
        title={monthLabel(date)}
        actions={
          <>
            <button type="button" className="btn btn-sm" aria-label="The month before" onClick={() => setDate(shiftMonth(date, -1))}>
              <Icon name="chevron-left" />
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setDate(today)}>
              Today
            </button>
            <button type="button" className="btn btn-sm" aria-label="The next month" onClick={() => setDate(shiftMonth(date, 1))}>
              <Icon name="chevron-right" />
            </button>
          </>
        }
      >
        {!data ? (
          <Skeleton height={320} />
        ) : (
          <div className="ok-stack" aria-busy={read.loading || undefined}>
            <Legend counts={countKinds(data)} />
            {data.autopilot?.cadence?.message && <p className="muted bl-generate-note">{data.autopilot.cadence.message}</p>}
            <div className={`bl-month ${read.loading ? 'is-rereading' : ''}`}>
              {WEEKDAYS.map((d) => (
                <div key={d} className="bl-dow">
                  {d}
                </div>
              ))}
              {days.map((key) => {
                const list = byDay.get(key) || [];
                return (
                  <button
                    key={key}
                    type="button"
                    className={`bl-day ${key.slice(0, 7) === monthKey ? '' : 'is-other'} ${key === today ? 'is-today' : ''}`}
                    data-day={key}
                    aria-pressed={key === date}
                    aria-label={`${dayLabel(key)}: ${daySummary(list)}`}
                    onClick={() => setDate(key)}
                  >
                    <span className="bl-day-number">{Number(key.slice(8))}</span>
                    {list.slice(0, 2).map((e) => (
                      <span key={e.id} className="bl-day-item">
                        <span className={`bl-mark is-${e.kind}`} aria-hidden="true" />
                        <span className={e.kind === 'planned' ? 'muted' : ''}>{e.kind === 'planned' ? 'Autopilot' : e.title}</span>
                      </span>
                    ))}
                    {list.length > 2 && <span className="muted">+{list.length - 2} more</span>}
                  </button>
                );
              })}
            </div>
            <section className="ok-stack" aria-label={dayLabel(date)}>
              <div className="se-bar">
                <h3 className="bl-day-head">{dayLabel(date)}</h3>
                {open && (
                  <button type="button" className="btn btn-sm" onClick={onNew}>
                    <Icon name="pencil" /> Write an article
                  </button>
                )}
              </div>
              {dayEntries.length === 0 ? (
                <p className="ok-none muted">
                  {open
                    ? 'Nothing on this day. Write an article, or give one of the drafts below this date.'
                    : 'Nothing was published on this day.'}
                </p>
              ) : (
                <DayEntries
                  entries={dayEntries}
                  priceWords={credits.say(price)}
                  onOpen={onOpen}
                  onMove={(e) => setScheduling({ post: e, at: whenOnDay(dayKey(e.at), e.at).toISOString(), move: true })}
                />
              )}
            </section>
          </div>
        )}
      </Panel>
      {data && drafts.length > 0 && (
        <Panel title="Drafts without a date" hint="Give one a day and it goes out then." flush>
          <ul className="bl-day-list">
            {drafts.map((d) => (
              <li key={d.id} className="bl-day-entry">
                <div className="bl-article-words">
                  <div className="bl-article-title">
                    <button type="button" onClick={() => onOpen(d.id)}>
                      {d.title}
                    </button>
                  </div>
                  <span className="muted">Last edited {fmt.date(d.updated_at)}</span>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  aria-label={`Schedule: ${d.title}`}
                  onClick={() => setScheduling({ post: d, at: open && date !== today ? whenOnDay(date).toISOString() : null, move: false })}
                >
                  <Icon name="calendar-days" /> Schedule
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {data && drafts.length === 0 && (
        <Empty icon="calendar-days" title="Every draft has its day">
          A draft without a date would be listed here, with the way to give it one.
        </Empty>
      )}
    </div>
  );
}
