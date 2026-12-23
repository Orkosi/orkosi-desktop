/**
 * _library-reviews.jsx — what an independent grader said of a text, a picture or a clip, and asking it for a grade.
 *
 *   GET  /api/customer-apps/:appId/reviews             ?kind&held&before&limit   (page.next_cursor)
 *   GET  /api/customer-apps/:appId/reviews/overview    the kinds, the limits, the mode in force, how many are held
 *   POST /api/customer-apps/:appId/reviews/grade       { kind, text, subject, brief, facts, improve }   uses credits
 *   POST /api/customer-apps/:appId/reviews/media       { url, words }                                   uses credits
 *   PUT  /api/customer-apps/:appId/reviews/media-mode  { mode: off | advise | required }
 *   (one review: _review.jsx)
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Field, Icon, Load, Modal, Panel, Toggle, fmt, useAct, useLoad } from '../../kit.jsx';
import { Lines, More, Note, Pick, countOf, useParts } from './_parts.jsx';
import { KINDS, MODES, askerOf, kindOf, verdictOf, waitsForPerson } from './_library.js';
import { Review } from './_review.jsx';

export function Reviews({ base, canEdit }) {
  const { toast } = useOrkosi();
  const [kind, setKind] = useState('');
  const [held, setHeld] = useState(false);
  const [open, setOpen] = useState(null);
  const [ask, setAsk] = useState(null); // 'text' or 'media'
  const { run, busy } = useAct();
  const overview = useLoad(() => api.get(`${base}/reviews/overview`), [base]);
  const about = itemOf(overview.data) || {};
  const list = useParts(
    async (before) => {
      const body = await api.get(`${base}/reviews`, {
        kind: kind || undefined,
        held: held ? 'true' : undefined,
        before: before || undefined,
        limit: 25,
      });
      return { rows: listOf(body), next: body?.page?.has_more ? body.page.next_cursor : null };
    },
    [base, kind, held],
    { every: 60000 },
  );
  const again = () => {
    overview.reload(true);
    list.reload();
  };
  const setMode = async (mode) => {
    if (await run(() => api.put(`${base}/reviews/media-mode`, { mode }), 'Saved.')) overview.reload(true);
  };
  const mode = about.media_review?.mode;
  const daily = Number(about.limits?.daily_per_product) || 0;
  return (
    <>
      {Number(about.held) > 0 && !held && (
        <Note
          tone="warn"
          title={
            about.held === 1
              ? '1 generated file did not pass its review and waits for your decision.'
              : `${fmt.num(about.held)} generated files did not pass their review and wait for your decision.`
          }
          action={
            <button type="button" className="btn btn-sm" onClick={() => setHeld(true)}>
              Show them
            </button>
          }
        />
      )}
      {mode && (
        <Panel
          title="Generated pictures and clips, before they are published"
          hint="A model that did not make the file looks at it before it goes to a social network or an ad account."
        >
          <div className="ac-bar">
            <Pick
              label="What happens"
              value={mode}
              disabled={!canEdit || busy}
              onChange={setMode}
              options={(about.modes || []).map((m) => ({ value: m.mode, label: MODES[m.mode]?.[0] || fmt.words(m.mode) }))}
            />
            <span className="muted">{MODES[mode]?.[1] || about.media_review.words}</span>
          </div>
        </Panel>
      )}
      <Panel
        title="Reviews"
        hint={`What an independent grader said, newest first.${daily ? ` ${fmt.num(about.asked_today || 0)} of ${fmt.num(daily)} gradings asked for in the last day.` : ''}`}
        flush
        actions={
          canEdit &&
          about.enabled !== false && (
            <>
              <button type="button" className="btn btn-sm btn-primary" onClick={() => setAsk('text')}>
                <Icon name="clipboard-check" /> Ask for a grade
              </button>
              <button type="button" className="btn btn-sm" onClick={() => setAsk('media')}>
                <Icon name="image" /> Review a picture or clip
              </button>
            </>
          )
        }
      >
        <div className="ac-line ac-bar">
          <Pick
            label="Kind of review"
            value={kind}
            onChange={setKind}
            options={[{ value: '', label: 'Every kind' }, ...Object.keys(KINDS).map((k) => ({ value: k, label: kindOf(k) }))]}
          />
          <Toggle label="Only what waits for a decision" checked={held} onChange={setHeld} />
        </div>
        <Load
          state={list.state}
          isEmpty={() => !list.rows.length}
          empty={
            kind || held ? (
              <Empty icon="search" title="No review matches">
                Change the kind, or show every review.
              </Empty>
            ) : (
              <Empty icon="clipboard-check" title="No reviews yet">
                Ask for a grade of a text here, or ask the assistant to grade something it wrote. Reviews of generated pictures appear when
                one is published.
              </Empty>
            )
          }
        >
          {() => (
            <Lines
              label="Reviews, newest first"
              items={list.rows.map((r) => ({
                id: r.id,
                icon: r.kind === 'media' ? 'image' : 'file-text',
                title: r.subject || kindOf(r.kind),
                onOpen: () => setOpen(r.id),
                sub: `${kindOf(r.kind)}, ${askerOf(r)}, ${Number(r.finding_count) ? countOf(r.finding_count, 'finding') : 'no findings'}`,
                right: (
                  <>
                    {waitsForPerson(r) && <Badge tone="warn">Waits for you</Badge>}
                    {r.score ? <span>{r.score} of 10</span> : null}
                    <Badge tone={verdictOf(r).tone}>{verdictOf(r).label}</Badge>
                    <span title={fmt.time(r.created_at)}>{fmt.ago(r.created_at)}</span>
                  </>
                ),
              }))}
            />
          )}
        </Load>
        <More list={list} label="Show older reviews" />
      </Panel>
      {open && <Review base={base} id={open} canEdit={canEdit} onClose={() => setOpen(null)} onDecided={again} />}
      {ask && (
        <AskForReview
          base={base}
          media={ask === 'media'}
          about={about}
          onClose={() => setAsk(null)}
          onAsked={(id) => {
            setAsk(null);
            setOpen(id);
            if (!id) toast('The grader is still reading. The review shows in this list when it is done.', 'ok');
            again();
          }}
        />
      )}
    </>
  );
}

/** Asking for a grade. It uses credits, so the button and the line above it say so. */
function AskForReview({ base, media, about, onClose, onAsked }) {
  const kinds = (about.kinds || []).filter((k) => k.kind !== 'media');
  const [form, setForm] = useState({
    kind: kinds[0]?.kind || 'copy',
    subject: '',
    text: '',
    brief: '',
    facts: '',
    improve: false,
    url: '',
    words: '',
  });
  const { run, busy } = useAct();
  const set = (name) => (e) => setForm({ ...form, [name]: e.target.value });
  const most = Number(about.limits?.max_text_chars) || 0;
  const size = form.text.trim().length;
  const send = async () => {
    const body = media
      ? { url: form.url.trim(), ...(form.words.trim() ? { words: form.words.trim() } : {}) }
      : {
          kind: form.kind,
          text: form.text,
          ...Object.fromEntries(['subject', 'brief', 'facts'].filter((k) => form[k].trim()).map((k) => [k, form[k].trim()])),
          ...(form.improve ? { improve: true } : {}),
        };
    const out = await run(() =>
      api.post(`${base}/reviews/${media ? 'media' : 'grade'}`, body).catch((err) => {
        // (a long text takes the grader longer than the app waits: it goes on and the review arrives in the list)
        if (err.code === 'TIMEOUT') return { review: null };
        throw err;
      }),
    );
    if (out) onAsked(itemOf(out)?.review?.id || null);
  };
  const ready = media ? /^(https?:\/\/|\/)\S+/.test(form.url.trim()) : size >= 20 && !(most && size > most);
  return (
    <Modal
      title={media ? 'Review a picture or clip' : 'Ask for a grade'}
      hint={
        media
          ? 'The grader looks at a picture stored in the media of this workspace, or at the cover frame of a clip: lettering, logos, hands and faces, and anything a network would refuse.'
          : 'A model of another family than the ones that write for this product judges the text. It did not write it.'
      }
      wide
      onClose={onClose}
      onSubmit={send}
      yes={media ? 'Ask for the review, uses credits' : 'Ask the grader, uses credits'}
      busy={busy}
      disabled={!ready}
    >
      {media ? (
        <>
          <Field label="Address of the file">
            <input className="input" value={form.url} onChange={set('url')} />
          </Field>
          <Field label="The words it is published with">
            <textarea className="input" rows={3} value={form.words} onChange={set('words')} />
          </Field>
        </>
      ) : (
        <>
          <div className="ok-form-row">
            <Field label="What it is" hint={KINDS[form.kind]?.[1]}>
              <select className="input select" value={form.kind} onChange={set('kind')}>
                {kinds.map((k) => (
                  <option key={k.kind} value={k.kind}>
                    {KINDS[k.kind] ? kindOf(k.kind) : k.title}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="A name for it">
              <input className="input" value={form.subject} onChange={set('subject')} placeholder="Pricing page hero" />
            </Field>
          </div>
          <Field
            label="The text"
            hint="Whole and unchanged: every finding quotes the words it rests on."
            error={
              most && size > most
                ? `The text is ${fmt.num(size)} characters; one grading reads at most ${fmt.num(most)}. Send it in parts.`
                : ''
            }
          >
            <textarea className="input" rows={7} value={form.text} onChange={set('text')} />
          </Field>
          <Field label="Who it is for and what it must do">
            <textarea className="input" rows={2} value={form.brief} onChange={set('brief')} />
          </Field>
          <Field label="Facts that are true" hint="Numbers, customers, prices you stand behind, so a true claim is not called invented.">
            <textarea className="input" rows={2} value={form.facts} onChange={set('facts')} />
          </Field>
          <Toggle
            label="Also write the improved version"
            hint="The whole text rewritten with the findings fixed. A longer answer uses more credits."
            checked={form.improve}
            onChange={(improve) => setForm({ ...form, improve })}
          />
        </>
      )}
      <p className="muted">One call to the grader model. It uses credits.</p>
    </Modal>
  );
}
