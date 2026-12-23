/**
 * _blog-plan.jsx — two tabs of the Blog about time: the Calendar (what went out, what is scheduled, what the
 * autopilot will write) and the Autopilot (Orkosi writes and publishes on its own, at a pace, until a limit).
 *
 *   GET /api/marketing/blog/calendar?product_slug&from&to   `{ items, drafts, planned, autopilot }` (62 days at most)
 *   GET|PUT /api/marketing/blog/autopilot                   its settings, the plan, this month's use, the price
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Facts, Field, Icon, Load, Panel, Toggle, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';

const DAY = 24 * 3600000;
const sameDay = (a, b) => a.toDateString() === b.toDateString();

/** The six weeks a month is drawn in, from the Monday on or before its first day. */
function daysOf(month) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const start = new Date(first.getFullYear(), first.getMonth(), 1 - ((first.getDay() + 6) % 7));
  return Array.from({ length: 42 }, (_v, n) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + n));
}

export function CalendarTab({ onOpen }) {
  const { product } = useOrkosi();
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const days = daysOf(month);
  const from = days[0].toISOString();
  const to = new Date(days[41].getTime() + DAY).toISOString();
  const read = useLoad(() => api.get('/marketing/blog/calendar', { product_slug: product.slug, from, to }), [product.slug, from]);
  const move = (by) => setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1));
  return (
    <Panel
      title={month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
      flush
      actions={
        <>
          <button type="button" className="btn btn-sm" aria-label="The month before" onClick={() => move(-1)}>
            <Icon name="chevron-left" />
          </button>
          <button type="button" className="btn btn-sm" aria-label="The next month" onClick={() => move(1)}>
            <Icon name="chevron-right" />
          </button>
        </>
      }
    >
      <Load state={read}>
        {(body) => {
          const { items = [], planned = [] } = itemOf(body) || {};
          return (
            <div className="se-month">
              {days.slice(0, 7).map((d) => (
                <div key={d.getDay()} className="se-dow">
                  {d.toLocaleDateString(undefined, { weekday: 'short' })}
                </div>
              ))}
              {days.map((d) => (
                <div
                  key={d.toISOString()}
                  className={`se-day ${d.getMonth() === month.getMonth() ? '' : 'is-other'} ${sameDay(d, new Date()) ? 'is-today' : ''}`}
                >
                  <span>{d.getDate()}</span>
                  {items
                    .filter((i) => sameDay(new Date(i.at), d))
                    .map((i) => (
                      <button key={i.id} type="button" title={`${i.title}, ${fmt.words(i.status)}`} onClick={() => onOpen(i.id)}>
                        {i.title}
                      </button>
                    ))}
                  {planned
                    .filter((p) => sameDay(new Date(p.at), d))
                    .map((p) => (
                      <span key={p.at} className="se-planned">
                        Autopilot
                      </span>
                    ))}
                </div>
              ))}
            </div>
          );
        }}
      </Load>
    </Panel>
  );
}

/** An hour kept in UTC, said in this computer's own time. */
const hourWords = (utc) => new Date(Date.UTC(2026, 0, 1, utc)).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

function AutopilotForm({ data, onSaved }) {
  const { product } = useOrkosi();
  const now = data.settings;
  const [form, setForm] = useState({
    interval_days: now.interval_days,
    publish_hour_utc: now.publish_hour_utc,
    monthly_limit: now.monthly_limit ?? '',
    topic_sources: now.topic_sources || [],
    article_types: now.article_types || [],
  });
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const cents = Number(data.price_cents || 0) + Number(data.writing_cents || 0);
  const send = async (body, words) => {
    if (await run(() => api.put('/marketing/blog/autopilot', { product_slug: product.slug, ...body }), words)) onSaved();
  };
  const body = { ...form, monthly_limit: form.monthly_limit === '' ? null : Number(form.monthly_limit) };
  const turn = async (on) => {
    if (on) {
      const yes = await confirm({
        title: 'Switch the autopilot on?',
        body: `Orkosi writes an article every ${form.interval_days} days and publishes it on its own, without asking. Each one costs about ${fmt.money(cents)} and its pictures, from your credits.`,
        yes: 'Switch it on',
      });
      if (!yes) return;
    }
    send({ ...body, enabled: on }, on ? 'The autopilot is on.' : 'The autopilot is off.');
  };
  const flip = (key, id) => setForm({ ...form, [key]: form[key].includes(id) ? form[key].filter((x) => x !== id) : [...form[key], id] });
  const choices = (key, label, list) => (
    <fieldset className="se-fields">
      <legend>{label}</legend>
      {(list || []).map((o) => (
        <label key={o.id} className="se-inline">
          <input type="checkbox" checked={form[key].includes(o.id)} onChange={() => flip(key, o.id)} /> {o.label}
        </label>
      ))}
    </fieldset>
  );
  const topics = data.topics || {};
  return (
    <div className="ok-stack">
      {asking}
      {data.paused && (
        <p className="se-banner is-bad">
          <Icon name="circle-alert" /> {data.paused.message}
        </p>
      )}
      <Panel title="Autopilot" hint="Orkosi picks a topic, writes the article and publishes it, at the pace you choose.">
        <Toggle
          checked={now.enabled}
          disabled={busy || data.plan?.included === false}
          label={now.enabled ? 'It is on' : 'It is off'}
          hint={data.plan?.included === false ? 'It is not in your plan.' : undefined}
          onChange={turn}
        />
        <Facts
          items={[
            ['Next article', data.queue?.next_publication_at ? fmt.time(data.queue.next_publication_at) : null],
            ['Written this month', `${data.usage?.this_month ?? 0}${data.usage?.limit > 0 ? ` of ${data.usage.limit}` : ''}`],
            ['Topics left', topics.remaining ?? 0],
            ['Each article', cents ? `About ${fmt.money(cents)} and its pictures` : null],
          ]}
        />
        {!topics.remaining && (
          <p className="muted">It has nothing to write about yet. Follow keywords on the SEO page to give it topics.</p>
        )}
      </Panel>
      <Panel title="The pace and the topics">
        <form
          className="ok-form"
          onSubmit={(e) => {
            e.preventDefault();
            send(body, 'Saved.');
          }}
        >
          <div className="ok-form-row">
            <Field label="Days between articles">
              <input
                className="input"
                type="number"
                min={data.cadence?.min_days || 4}
                max={data.cadence?.max_days || 30}
                value={form.interval_days}
                onChange={(e) => setForm({ ...form, interval_days: Number(e.target.value) })}
              />
            </Field>
            <Field label="Published at" hint="In your own time.">
              <select
                className="input select"
                value={form.publish_hour_utc}
                onChange={(e) => setForm({ ...form, publish_hour_utc: Number(e.target.value) })}
              >
                {Array.from({ length: 24 }, (_v, h) => (
                  <option key={h} value={h}>
                    {hourWords(h)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="At most, each month" hint="Left empty, the pace alone decides.">
            <input
              className="input"
              type="number"
              min={1}
              value={form.monthly_limit}
              onChange={(e) => setForm({ ...form, monthly_limit: e.target.value })}
            />
          </Field>
          {data.cadence?.message && <p className="se-note">{data.cadence.message}</p>}
          {choices('topic_sources', 'Topics come from', data.options?.sources)}
          {choices('article_types', 'Kinds of article', data.options?.types)}
          <div>
            <button type="submit" className="btn btn-primary" disabled={busy || !form.topic_sources.length || !form.article_types.length}>
              Save
            </button>
          </div>
        </form>
      </Panel>
    </div>
  );
}

export function AutopilotTab() {
  const { product } = useOrkosi();
  const read = useLoad(() => api.get('/marketing/blog/autopilot', { product_slug: product.slug }), [product.slug]);
  return <Load state={read}>{(body) => <AutopilotForm data={itemOf(body)} onSaved={() => read.reload(true)} />}</Load>;
}
