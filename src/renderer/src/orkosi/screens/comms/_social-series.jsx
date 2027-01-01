/**
 * _social-series.jsx: the Series tab of Social. The series of the product (each a card: on or off and why, how
 * often, what it makes, what a week costs against what it spent and its ceiling, its pieces) and, under them, the
 * forms a new series can take. The rules are `_social-series.js`, the setup `_social-series-form.jsx`.
 *
 *   GET    /marketing/social/series ?product_slug=        → { series, forms, accounts, options, limits, plan, platform_enabled }
 *   PATCH  /marketing/social/series/:id                   { product_slug, enabled } → the series; refused with what is missing
 *   DELETE /marketing/social/series/:id ?product_slug=
 *   GET    /marketing/social/series/:id/pieces            what it made, newest first, a page at a time
 *   POST   /marketing/social/series/:id/next-piece        { product_slug, medium } → the words of the next piece; the
 *                                                         model writes, nothing is generated, stored or posted
 */
import { useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { call } from '../../../desktop.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Failed, Icon, Modal, Out, Skeleton, Toggle, fmt, useAct, useLoad } from '../../kit.jsx';
import { networkLabel } from '../../network-marks.js';
import { More, Pick, useDo, usePages } from './_parts.jsx';
import { SOCIAL } from './_social-compose.jsx';
import { SeriesDialog } from './_social-series-form.jsx';
import {
  NO_FIGURE_SOURCE,
  factsOf,
  figuresOf,
  formIcon,
  madeOf,
  mediaLabels,
  mediaOf,
  needOf,
  pieceStatus,
  postsOf,
  previewOutcome,
  refusalOf,
  statusOf,
} from './_social-series.js';
import './social-acct.css';
import './social-series.css';

const PIECES_PAGE = 10;

/** What the piece made, small: the picture, or the first frame of the clip. A press opens the file itself. */
function Made({ made, label }) {
  return (
    <button
      type="button"
      className="ss-made"
      data-series="piece-made"
      aria-label={`Open the ${String(label).toLowerCase()} of this piece`}
      onClick={() => call('open:external', made.url).catch(() => {})}
    >
      {made.video ? (
        <video src={`${made.url}#t=0.1`} width={64} height={64} preload="metadata" muted playsInline />
      ) : (
        <img src={made.url} alt="" width={64} height={64} loading="lazy" />
      )}
    </button>
  );
}

/** What a series made, newest first: its picture or clip, what became of it, and of its post on each network. */
function Pieces({ series, state }) {
  const { product } = useOrkosi();
  const list = usePages(
    (page) => api.get(`${SOCIAL}/series/${seg(series.id)}/pieces`, { product_slug: product.slug, ...page }),
    [series.id, product.slug],
    { size: PIECES_PAGE },
  );
  const labels = mediaLabels(state);
  if (list.error) return <Failed error={list.error} onRetry={() => list.reload()} />;
  if (list.loading && !list.data) return <Skeleton rows={2} cols={2} />;
  if (!list.rows.length)
    return (
      <Empty icon="layers" title="No piece yet">
        {series.enabled ? 'The first piece is made when the series is next due.' : 'Pieces are listed here once the series is on.'}
      </Empty>
    );
  return (
    <div data-series="pieces">
      <ul className="ss-rows">
        {list.rows.map((p) => {
          const status = pieceStatus(p, fmt);
          const sources = (Array.isArray(p.sources) ? p.sources : []).map((s) => s.site || s.title).filter(Boolean);
          const figures = figuresOf(p);
          const posts = postsOf(p, fmt);
          const made = madeOf(p);
          const label = labels.get(p.medium) || p.medium;
          return (
            <li key={p.id} data-piece={p.id} data-status={p.status}>
              {made && <Made made={made} label={label} />}
              <span className="ss-words">
                <strong>{p.subject || 'No subject'}</strong>
                <span className="muted">
                  {label} · {fmt.time(p.due_at)}
                  {p.credits > 0 && <> · {fmt.money(p.credits)}</>}
                </span>
                {posts.length < 2 && status.detail && <span className="muted">{status.detail}</span>}
                {posts.length > 1 && (
                  <ul className="ss-posts" data-series="piece-posts">
                    {posts.map((post) => (
                      <li key={post.id} data-post={post.id}>
                        <Badge tone={post.tone}>{post.label}</Badge>
                        <span className="muted">
                          {post.network ? networkLabel(post.network) : 'Post'}
                          {post.detail && <> · {post.detail}</>}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {sources.length > 0 && <span className="muted">Source: {sources.join(', ')}</span>}
                {figures.length > 0 && (
                  <span className="muted" data-series="piece-figures">
                    Figures:{' '}
                    {figures.map((f) => `${f.figure} from ${f.sources.length ? f.sources.join(', ') : NO_FIGURE_SOURCE}`).join('; ')}
                  </span>
                )}
              </span>
              {posts.length < 2 && (
                <Badge tone={status.tone} status={p.status}>
                  {status.label}
                </Badge>
              )}
            </li>
          );
        })}
      </ul>
      <More list={list} />
    </div>
  );
}

const Part = ({ title, children }) => (
  <section className="ss-part">
    <h3>{title}</h3>
    {children}
  </section>
);

/** The words of the next piece, before the series is on. Nothing is generated, stored or posted. */
function NextPiece({ series, state, onClose }) {
  const { product } = useOrkosi();
  const media = mediaOf({ media: series.media }, state);
  const [medium, setMedium] = useState(series.media[0]);
  const [piece, setPiece] = useState(null);
  const { run, busy } = useAct();
  const write = async () => {
    const answer = await run(() =>
      api.post(`${SOCIAL}/series/${seg(series.id)}/next-piece`, { product_slug: product.slug, medium }, undefined, { slow: true }),
    );
    if (answer) setPiece(itemOf(answer));
  };
  const outcome = previewOutcome(piece);
  const script = piece?.script || {};
  const lines = Array.isArray(script.lines) ? script.lines : [];
  const scenes = Array.isArray(script.scenes) ? script.scenes : [];
  const sources = Array.isArray(piece?.sources) ? piece.sources : [];
  return (
    <Modal
      title={`Words of the next piece: ${series.name}`}
      hint="The words are written now, as they would be on its day. Nothing is generated, saved or posted, and only the writing is charged."
      onClose={onClose}
      wide
      actions={
        <>
          {media.length > 1 && (
            <Pick
              label="Made as"
              value={medium}
              disabled={busy}
              onChange={setMedium}
              options={media.map((m) => ({ id: m.id, label: m.label }))}
            />
          )}
          <button type="button" className="btn btn-primary" onClick={write} disabled={busy} aria-busy={busy} data-series="write">
            {busy && <Icon name="loader-circle" className="spin" />} {busy ? 'Writing' : piece ? 'Write another' : 'Write the words'}
          </button>
        </>
      }
    >
      <div className="ok-stack" data-series="next-piece" aria-busy={busy}>
        {!piece && !busy && <p className="muted">Press "Write the words" to read what the next piece of this series would say.</p>}
        {busy && <Skeleton lines={6} />}
        {!busy && outcome && (
          <div className="sa-note is-warn" role="status" data-outcome={piece.outcome}>
            <strong>{outcome.title}</strong>
            <p>{outcome.message}</p>
          </div>
        )}
        {!busy && piece && !outcome && (
          <div className="ok-stack" data-series="next-written">
            <div>
              <span className="muted">Subject</span>
              <p className="ss-subject">{piece.subject}</p>
            </div>
            {lines.length > 0 && (
              <Part title={piece.seconds ? `What is said, in about ${piece.seconds} seconds` : 'What is said'}>
                <ol>
                  {lines.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ol>
              </Part>
            )}
            {script.headline && (
              <Part title="On the picture">
                <div className="ss-quote">
                  <strong>{script.headline}</strong>
                  {script.subline && <span className="muted">{script.subline}</span>}
                </div>
              </Part>
            )}
            {scenes.length > 0 && (
              <Part title={scenes.length === 1 ? 'What the picture shows' : 'What the pictures show'}>
                <ol className="muted">
                  {scenes.map((scene, i) => (
                    <li key={i}>{scene}</li>
                  ))}
                </ol>
              </Part>
            )}
            {Object.entries(piece.captions || {}).map(([network, text]) => (
              <Part key={network} title={network === 'post' ? 'Caption' : `Caption for ${networkLabel(network)}`}>
                <p className="ss-quote ss-caption" data-caption={network}>
                  {text}
                </p>
              </Part>
            ))}
            {(piece.hashtags || []).length > 0 && (
              <div className="ss-tags" role="group" aria-label="Hashtags">
                {piece.hashtags.map((tag) => (
                  <Badge key={tag}>#{tag}</Badge>
                ))}
              </div>
            )}
            {sources.length > 0 && (
              <Part title={sources.length === 1 ? 'The source it names' : 'The sources it names'}>
                <ul data-series="next-sources">
                  {sources.map((s) => (
                    <li key={s.url}>
                      <Out href={s.url}>{s.title || s.site}</Out>
                      <span className="muted">
                        {' '}
                        · {s.site}
                        {s.published_at && <> · {fmt.date(s.published_at)}</>}
                      </span>
                    </li>
                  ))}
                </ul>
              </Part>
            )}
            {figuresOf(piece).length > 0 && (
              <Part title={figuresOf(piece).length === 1 ? 'Where its figure comes from' : 'Where each figure comes from'}>
                <ul data-series="next-figures">
                  {figuresOf(piece).map((f) => (
                    <li key={f.figure}>
                      <strong>{f.figure}</strong>
                      <span className="muted"> · {f.sources.length ? f.sources.join(', ') : NO_FIGURE_SOURCE}</span>
                    </li>
                  ))}
                </ul>
              </Part>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

/** One series of the product at a glance. */
function SeriesCard({ series, state, busy, onToggle, onEdit, onPreview, onRemove }) {
  const [open, setOpen] = useState(false);
  const status = statusOf(series, state, fmt);
  return (
    <article className="sa-strip ss-card" data-series-card={series.id} data-status={status.key}>
      <div className="sa-strip-head">
        <span className="ss-tile" aria-hidden="true">
          <Icon name={formIcon(series.form_id)} size={16} />
        </span>
        <div className="sa-words">
          <h2>
            {series.name}{' '}
            <Badge tone={status.tone} status={status.key}>
              {status.label}
            </Badge>
          </h2>
          {series.form?.label && series.form.label !== series.name && <span className="muted">{series.form.label}</span>}
          <p className="muted" data-series="detail">
            {status.detail}
          </p>
        </div>
        <Toggle checked={series.enabled} disabled={busy} label={series.enabled ? 'On' : 'Off'} onChange={(on) => onToggle(series, on)} />
      </div>
      {series.subject && <p className="ss-said">{series.subject}</p>}
      <dl className="sa-facts">
        {factsOf(series, state, fmt).map((f) => (
          <div key={f.id}>
            <dt>{f.label}</dt>
            <dd data-fact={f.id}>{f.value}</dd>
            {f.hint && <dd className="muted ss-hint">{f.hint}</dd>}
          </div>
        ))}
      </dl>
      <div className="ss-actions">
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => onPreview(series)} data-series="preview">
          <Icon name="eye" /> Words of the next piece
        </button>
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          data-series="pieces-toggle"
        >
          <Icon name="chevron-down" className={open ? 'ss-turned' : ''} /> Pieces
        </button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => onEdit(series)} data-series="edit">
          <Icon name="cog" /> Settings
        </button>
        <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => onRemove(series)} data-series="remove">
          <Icon name="trash-2" /> Remove
        </button>
      </div>
      {open && <Pieces series={series} state={state} />}
    </article>
  );
}

/** The Series tab. `onChanged`: a series was switched or saved, so the posts may have changed; `onConnect` opens Accounts. */
export function Series({ onChanged, onConnect }) {
  const { product, go, toast } = useOrkosi();
  const board = useLoad(() => api.get(`${SOCIAL}/series`, { product_slug: product.slug }).then(itemOf), [product.slug]);
  const [setup, setSetup] = useState(null); // { form, series|null, refused|null }
  const [preview, setPreview] = useState(null);
  const [switching, setSwitching] = useState(false);
  const state = board.data;
  const put = (series) =>
    board.setData((s) => ({
      ...s,
      series: s.series.some((x) => x.id === series.id) ? s.series.map((x) => (x.id === series.id ? series : x)) : [...s.series, series],
    }));
  const removing = useDo(() => {
    board.reload(true);
    onChanged?.();
  });
  const toggle = async (series, on) => {
    setSwitching(true);
    try {
      put(itemOf(await api.patch(`${SOCIAL}/series/${seg(series.id)}`, { product_slug: product.slug, enabled: on })));
      onChanged?.();
    } catch (err) {
      // a switch-on that is refused opens the setup with what is missing, each at its field
      if (refusalOf(err)) setSetup({ form: series.form, series, refused: err });
      else toast(err.message);
    } finally {
      setSwitching(false);
    }
  };
  if (board.error) return <Failed error={board.error} onRetry={() => board.reload()} />;
  if (!state) return <Skeleton card height={160} />;
  const busy = switching || removing.busy;
  const atLimit = state.series.length >= state.limits.max_series;
  return (
    <div className="ok-stack ss-board" data-series="board">
      {removing.asking}
      <p className="muted ss-lead">
        A series is one kind of piece, made and posted on a schedule: you say what it is about, Orkosi writes each piece from the facts of
        your product, makes it in your brand and posts it or holds it for your approval.
      </p>
      {state.platform_enabled === false && (
        <div className="sa-note is-info" role="status" data-series="platform-off">
          <strong>Series are switched off for the whole platform right now.</strong>
          <p>Your settings are kept and nothing is made until they are back.</p>
        </div>
      )}
      {state.plan?.included === false && (
        <div className="sa-note is-info" role="status" data-series="plan-note">
          <strong>Switching a series on is not part of your plan.</strong>
          <p>You can set a series up and read the words of its pieces now.</p>
          <span className="cm-actions">
            <button type="button" className="btn btn-sm" onClick={() => go('plan')}>
              See the plans that include it
            </button>
          </span>
        </div>
      )}
      {state.accounts.length === 0 && (
        <div className="sa-note" role="status" data-series="no-accounts">
          <strong>No account is connected for this product yet, so a series has nowhere to post.</strong>
          <span className="cm-actions">
            <button type="button" className="btn btn-sm" onClick={onConnect}>
              Connect Instagram or TikTok
            </button>
          </span>
        </div>
      )}
      {state.series.length > 0 && (
        <section className="ok-stack" aria-label="Your series">
          <h2 className="ss-title">
            Your series <span className="muted">{fmt.of(state.series.length, state.limits.max_series)}</span>
          </h2>
          {state.series.map((series) => (
            <SeriesCard
              key={series.id}
              series={series}
              state={state}
              busy={busy}
              onToggle={toggle}
              onEdit={(s) => setSetup({ form: s.form, series: s, refused: null })}
              onPreview={setPreview}
              onRemove={(s) =>
                removing.act(() => api.del(`${SOCIAL}/series/${seg(s.id)}`, { product_slug: product.slug }), 'The series was removed.', {
                  title: `Remove ${s.name}?`,
                  body: 'The series and the record of its pieces are removed. The posts it made stay under Posts.',
                  yes: 'Remove series',
                  danger: true,
                })
              }
            />
          ))}
        </section>
      )}
      <section className="ok-stack" aria-label="Start a series">
        <div>
          <h2 className="ss-title">{state.series.length ? 'Start another' : 'Choose a form'}</h2>
          <p className="muted">
            {atLimit
              ? `A product has at most ${fmt.num(state.limits.max_series)} series. Remove one to start another.`
              : 'Press one to set it up. A new series is saved off: nothing is made until you switch it on.'}
          </p>
        </div>
        <ul className="ss-forms" data-series="forms">
          {state.forms.map((form) => (
            <li key={form.id}>
              <button
                type="button"
                className="ss-form"
                disabled={atLimit}
                data-form={form.id}
                onClick={() => setSetup({ form, series: null, refused: null })}
              >
                <span className="ss-tile" aria-hidden="true">
                  <Icon name={formIcon(form.id)} size={16} />
                </span>
                <span className="ss-words">
                  <strong>{form.label}</strong>
                  <span className="muted">{form.summary}</span>
                  <span className="muted ss-hint">
                    {[
                      mediaOf(form, state)
                        .map((m) => m.label)
                        .join(', '),
                      needOf(form),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      {setup && (
        <SeriesDialog
          key={setup.series?.id || setup.form.id}
          form={setup.form}
          series={setup.series}
          refused={setup.refused}
          state={state}
          onClose={() => setSetup(null)}
          onStale={() => board.reload(true)}
          onConnect={() => {
            setSetup(null);
            onConnect?.();
          }}
          onSaved={(series, { close }) => {
            put(series);
            if (close) setSetup(null);
            onChanged?.();
          }}
        />
      )}
      {preview && <NextPiece series={preview} state={state} onClose={() => setPreview(null)} />}
    </div>
  );
}
