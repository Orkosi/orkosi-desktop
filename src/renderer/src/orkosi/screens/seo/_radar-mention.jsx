/**
 * _radar-mention.jsx — one mention, whole: what was written and where, why it was marked (the harm, how serious,
 * the tone), then who is behind the website it is on, read from public records. From here it is marked reviewed,
 * dismissed or brought back (it stays open), or handed to the product's agents as a task.
 *
 *   GET   /api/marketing/brand-radar/mentions/:id          with `site`; `?fresh=true` looks the website up again now
 *   PATCH /api/marketing/brand-radar/mentions/:id          `{ status: 'new'|'reviewed'|'dismissed' }`
 *   POST  /api/marketing/brand-radar/mentions/:id/task     `{ task_id, created }`
 */
import { useCallback } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Facts, Icon, Modal, Out, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { SiteReading, useAskAgain } from './_radar-site.jsx';
import { siteBeingRead } from './_radar-model.js';
import { SENTIMENT_TONE, STATUS_TONE, findWords, harmOf, placeWords, seriousWord } from './_radar-words.js';

/** A moment with its day; the year too once it is not this one (the kit's short form drops it). */
export const whenWords = (value, dayOnly = false) => {
  if (!value) return '';
  if (dayOnly) return fmt.date(value);
  const d = new Date(value);
  return Number.isNaN(d.getTime()) || d.getFullYear() === new Date().getFullYear()
    ? fmt.time(value)
    : `${fmt.date(value)}, ${fmt.time(value).split(', ').pop()}`;
};

export default function OneMention({ mention, onClose, onChanged }) {
  const { go } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const path = `/marketing/brand-radar/mentions/${mention.id}`;
  const read = useLoad(() => api.get(path), [path]);
  const m = { ...mention, ...itemOf(read.data) };
  const harm = harmOf(m);
  const words = findWords(m);
  const who = m.author_handle || m.author_name;
  // the website's records can take longer to read than a request may last: the server answers the mention at once
  // with `site.pending` and reads on; the window asks again until the reading is in (about a minute at most)
  const { setData } = read;
  const again = useCallback(async () => {
    try {
      setData(await api.get(path));
    } catch {
      /* what is shown stays; the next ask may answer */
    }
  }, [path, setData]);
  const reading = read.data !== undefined && siteBeingRead(m.site);
  const gaveUp = useAskAgain(reading, again);
  const lookUp = async () => {
    const out = await run(() => api.get(path, { fresh: true }));
    if (out) read.setData(out);
  };
  const mark = async (status, said) => {
    const out = await run(() => api.patch(path, { status }), said);
    if (!out) return;
    read.setData((cur) => ({ data: { ...itemOf(cur), ...itemOf(out), site: itemOf(cur)?.site } }));
    onChanged();
  };
  const hand = async () => {
    if (!(await confirm({ title: 'Hand it to Orkosi?', body: words.hand, yes: 'Make the task' }))) return;
    const out = itemOf(await run(() => api.post(`${path}/task`, {}), 'The task is made.'));
    if (!out) return;
    read.setData((cur) => {
      const was = itemOf(cur) || {};
      return { data: { ...was, task_id: out.task_id, status: was.status === 'new' ? 'reviewed' : was.status } };
    });
    onChanged();
  };
  return (
    <>
      <Modal
        title={m.title || m.source_domain}
        hint={words.about}
        onClose={onClose}
        wide
        footer={
          <div className="row end">
            {m.status === 'dismissed' ? (
              <button type="button" className="btn" disabled={busy} onClick={() => mark('new', 'Brought back.')}>
                <Icon name="undo-2" /> Bring back
              </button>
            ) : (
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => mark('dismissed', 'Dismissed.')}>
                <Icon name="eye-off" /> Dismiss
              </button>
            )}
            {m.status === 'new' && (
              <button type="button" className="btn" disabled={busy} onClick={() => mark('reviewed', 'Marked as reviewed.')}>
                <Icon name="check" /> Mark as reviewed
              </button>
            )}
            {m.task_id ? (
              <button type="button" className="btn btn-primary" onClick={() => go('tasks', { task: m.task_id })}>
                Open the task
              </button>
            ) : (
              <button type="button" className="btn btn-primary" disabled={busy} onClick={hand}>
                <Icon name="list-todo" /> Hand it to Orkosi
              </button>
            )}
          </div>
        }
      >
        <div className="ok-stack">
          <div className="se-inline">
            {harm && <Badge tone={harm[0]}>{harm[1]}</Badge>}
            <Badge tone={SENTIMENT_TONE[m.sentiment] || 'muted'}>{fmt.words(m.sentiment || 'neutral')}</Badge>
            <Badge tone={STATUS_TONE[m.status] || 'muted'} status={m.status}>
              {fmt.words(m.status)}
            </Badge>
          </div>
          {m.summary && <p className="se-line">{m.summary}</p>}
          {m.snippet && <blockquote className="se-quote">{m.snippet}</blockquote>}
          <Facts
            items={[
              ['Place', placeWords(m.source)],
              ['Written by', who],
              [words.when, whenWords(m.published_at || m.found_at, words.dayOnly)],
              ['Matched', m.matched_term],
              harm ? ['How serious', fmt.words(seriousWord(m))] : null,
            ]}
          />
          {m.url && <Out href={m.url}>{words.open}</Out>}
          {words.note && <p className="se-note">{words.note}</p>}
          <section className="rd-section" aria-labelledby="rd-site-title">
            <div className="rd-section-head">
              <h3 id="rd-site-title">Who is behind {m.source_domain}</h3>
              <button type="button" className="btn btn-sm btn-ghost" disabled={busy || reading} onClick={lookUp}>
                <Icon name={busy || reading ? 'loader-circle' : 'refresh-cw'} className={busy || reading ? 'spin' : ''} />{' '}
                {busy || reading ? 'Looking it up' : 'Look it up again'}
              </button>
            </div>
            {read.error ? (
              <div className="se-inline">
                <span className="muted">The mention could not be read again.</span>
                <button type="button" className="btn btn-sm" onClick={() => read.reload()}>
                  <Icon name="rotate-cw" /> Try again
                </button>
              </div>
            ) : (
              <SiteReading site={read.data === undefined ? { pending: true } : m.site} gaveUp={gaveUp} />
            )}
          </section>
          {m.task_id && (
            <p className="rd-task" role="status">
              <Icon name="check" size={14} /> Your agents have this as task #{m.task_id}.
            </p>
          )}
        </div>
      </Modal>
      {asking}
    </>
  );
}
