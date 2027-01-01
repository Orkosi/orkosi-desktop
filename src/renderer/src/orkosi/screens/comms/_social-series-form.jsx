/**
 * _social-series-form.jsx: the setup of one series: what it is about (with a few subjects the model suggests for
 * this product when asked), what it makes, when, where it posts, how its pieces go out, and the money: what a piece
 * and a week cost, the weekly ceiling and the switch. The rules are `_social-series.js`.
 *
 *   POST  /marketing/social/series/estimate      the draft → { per_piece, credits_per_piece, credits_per_week, pieces_per_week, suggested_ceiling_credits }
 *   POST  /marketing/social/series/suggestions   { product_slug, form_id, context, language } → { suggestions: [{ subject, why }] }
 *   POST  /marketing/social/series               a new series, always saved off
 *   PATCH /marketing/social/series/:id           a change; `enabled: true` is refused with everything that is missing
 * A series spends credits without a click, so the cost stands above the switch and the switch is refused without a
 * ceiling. No price is written here: every figure is the estimate's.
 */
import { useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Icon, Modal, Skeleton, Toggle, fmt, useAct, useConfirm } from '../../kit.jsx';
import { NetworkMark } from '../../NetworkMark.jsx';
import { networkLabel } from '../../network-marks.js';
import { Pick } from './_parts.jsx';
import { Group, Line, Suggestions, useEstimate } from './_social-series-parts.jsx';
import { SOCIAL } from './_social-compose.jsx';
import {
  MODES,
  WEEKDAYS,
  accountsOf,
  bodyOf,
  costLines,
  draftOf,
  draftProblem,
  laterLengthText,
  lengthsOf,
  mediaOf,
  mediumIcon,
  piecesAWeek,
  refusalOf,
  rhythmText,
  saidAt,
} from './_social-series.js';

/**
 * The setup. `series`: the saved one, or none for a new series of `form`. `refused`: the refusal of a switch-on
 * pressed on the card, shown at its fields as the dialog opens.
 */
export function SeriesDialog({ form, series, refused, state, onClose, onSaved, onStale, onConnect }) {
  const { product, go } = useOrkosi();
  const [draft, setDraft] = useState(() => ({ ...draftOf(form, state, series), ...(refused ? { enabled: true } : {}) }));
  const set = (key, value) => setDraft((d) => ({ ...d, [key]: value }));
  const [refusal, setRefusal] = useState(() => refusalOf(refused));
  const [other, setOther] = useState(null);
  const [saved, setSaved] = useState(series);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const { estimate, loading } = useEstimate(form, draft, state);
  const problem = draftProblem(draft, state);
  const included = state.plan?.included !== false;
  const media = mediaOf(form, state);
  const filmed = media.some((m) => m.filmed && draft.media.includes(m.id));
  const lengths = lengthsOf(state, draft.length_seconds);
  // a headline is lettered on a picture or a story; a music bed lies under a narrated video, which Orkosi assembles
  const still = draft.media.some((id) => id === 'image' || id === 'story');
  const beds = draft.media.includes('video') ? state.options?.music || [] : [];
  const accounts = accountsOf(state, draft.media);
  const turningOn = draft.enabled && !saved?.enabled;
  const flip = (key, value) => set(key, draft[key].includes(value) ? draft[key].filter((v) => v !== value) : [...draft[key], value]);
  const wrongAt = (field) => (problem?.field === field ? problem.message : saidAt(refusal, field)[0]);
  const range = state.options?.every_days || { min: 1, max: 30 };
  const suggested = estimate?.suggested_ceiling_credits;

  const save = async () => {
    if (
      draft.enabled &&
      draft.mode === 'publish' &&
      (turningOn || saved?.mode !== 'publish') &&
      !(await confirm({
        title: 'Post without asking you?',
        body: 'Its pieces go out by themselves, for everyone to see, and use credits.',
        yes: 'Post by itself',
      }))
    )
      return;
    setRefusal(null);
    setOther(null);
    let kept = saved;
    try {
      // a new series is always saved off; switching it on is a change of its own, so a refusal keeps what was written
      if (!kept) {
        kept = itemOf(await api.post(`${SOCIAL}/series`, bodyOf(product.slug, draft, form, state)));
        setSaved(kept);
        onSaved(kept, { close: !draft.enabled });
        if (!draft.enabled) return;
      }
      const body = bodyOf(product.slug, draft, form, state, { withForm: false, withEnabled: true });
      onSaved(itemOf(await api.patch(`${SOCIAL}/series/${seg(kept.id)}`, body)), { close: true });
    } catch (err) {
      const known = refusalOf(err);
      if (known) setRefusal(known);
      else setOther(err.message);
      if (known?.stale) onStale();
    }
  };

  return (
    <Modal
      title={saved ? saved.name : `New series: ${form.label}`}
      hint={form.summary}
      onClose={onClose}
      onSubmit={() => run(save)}
      yes={turningOn ? 'Save and switch on' : saved ? 'Save series' : 'Save series, off'}
      busy={busy}
      disabled={Boolean(problem)}
      wide
    >
      {asking}
      <div className="ok-stack ss-setup" data-series="setup">
        {!included && (
          <div className="sa-note is-info" role="status">
            <strong>Switching a series on is not part of your plan.</strong>
            <p>You can set it up and read the words of its pieces now.</p>
            <span className="cm-actions">
              <button type="button" className="btn btn-sm" onClick={() => go('plan')}>
                See the plans that include it
              </button>
            </span>
          </div>
        )}
        {/* what was refused stands first: the dialog opens at its top, and each thing is said again at its field */}
        {(refusal || other) && (
          <div className="sa-note is-warn" role="alert" data-series="refused">
            <strong>
              {refusal ? (turningOn ? 'It is saved, and not switched on yet' : 'It could not be saved') : 'It could not be saved'}
            </strong>
            {refusal ? (
              <ul className="ss-missing">
                {refusal.items.map((i) => (
                  <li key={i.code} data-missing={i.code}>
                    {i.message}
                  </li>
                ))}
              </ul>
            ) : (
              <p>{other}</p>
            )}
          </div>
        )}
        <Group icon="pen-line" title="What it is about">
          <Line label="Name">
            <input className="input" value={draft.name} maxLength={200} disabled={busy} onChange={(e) => set('name', e.target.value)} />
          </Line>
          <Line
            label="Subject"
            error={saidAt(refusal, 'subject')[0]}
            hint="In your own words: what every piece of this series is about. Each piece takes a subject of its own inside it."
          >
            <textarea
              className="textarea input"
              rows={3}
              maxLength={2000}
              value={draft.subject}
              disabled={busy}
              onChange={(e) => set('subject', e.target.value)}
            />
          </Line>
          <Suggestions form={form} draft={draft} set={set} disabled={busy} />
          {form.needs_owner_material && (
            <Line
              label="Your material"
              error={saidAt(refusal, 'owner_material')[0]}
              hint="This form says only what you give it here: your own words, results and stories. Nothing is added to it."
            >
              <textarea
                className="textarea input"
                rows={5}
                maxLength={40000}
                value={draft.owner_material}
                disabled={busy}
                onChange={(e) => set('owner_material', e.target.value)}
              />
            </Line>
          )}
          <Line
            label="What the pieces should know"
            hint="Optional. Who it speaks to, the angle, what to leave out. The facts and the voice of the product are already known."
          >
            <textarea
              className="textarea input"
              rows={3}
              maxLength={8000}
              value={draft.context}
              disabled={busy}
              onChange={(e) => set('context', e.target.value)}
            />
          </Line>
        </Group>

        <Group icon="film" title="What it makes" hint="Several alternate, piece by piece.">
          <div className="ok-field">
            <div className="ss-choices" role="group" aria-label="Made as" data-series="media">
              {media.map((m) => {
                const on = draft.media.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    className={`ss-choice ${on ? 'is-on' : ''}`}
                    aria-pressed={on}
                    // a medium the plan does not make is not offered; one a saved series holds can still be taken off
                    disabled={busy || (Boolean(m.blocked) && !on)}
                    data-medium={m.id}
                    data-blocked={m.blocked ? 'true' : undefined}
                    onClick={() => flip('media', m.id)}
                  >
                    <Icon name={mediumIcon(m.id)} size={16} />
                    <span>{m.label}</span>
                    {m.blocked && <span className="muted ss-choice-note">Not in your plan</span>}
                  </button>
                );
              })}
            </div>
            {[...new Set(media.map((m) => m.blocked).filter(Boolean))].map((sentence) => (
              <span key={sentence} className="muted" data-plan-refusal>
                {sentence}
              </span>
            ))}
            {wrongAt('media') && (
              <span className="ok-field-error" role="alert">
                {wrongAt('media')}
              </span>
            )}
          </div>
          <div className="ss-two">
            {filmed && (
              <Line label="Length of a video">
                <Pick
                  label="Length of a video"
                  value={draft.length_seconds}
                  disabled={busy}
                  onChange={(v) => set('length_seconds', v)}
                  options={lengths.offered.map((s) => ({ id: String(s), label: `${s} seconds` }))}
                />
                {lengths.later.map((row) => (
                  <span key={row.plan} className="muted ss-choice-note" data-series="length-plan">
                    {laterLengthText(row)}
                  </span>
                ))}
              </Line>
            )}
            {beds.length > 0 && (
              <Line
                label="Music under a narrated video"
                hint="Played quietly under the voice. Your plan decides whether a video can carry music."
              >
                <Pick
                  label="Music under a narrated video"
                  value={draft.music}
                  disabled={busy}
                  onChange={(v) => set('music', v)}
                  options={[
                    { id: '', label: 'No music' },
                    ...beds.map((b) => ({ id: b.id, label: b.credits > 0 ? `${b.label}, ${fmt.money(b.credits)} a video` : b.label })),
                  ]}
                />
              </Line>
            )}
            <Line label="Language">
              <Pick
                label="Language"
                value={draft.language}
                disabled={busy}
                onChange={(v) => set('language', v)}
                options={[
                  { id: '', label: 'The language of the product' },
                  ...(state.options?.languages || []).map((l) => ({ id: l.code, label: l.label })),
                ]}
              />
            </Line>
          </div>
          {filmed && (
            <div className="ss-two">
              <Toggle
                checked={draft.captions}
                disabled={busy}
                label="Captions on the video"
                hint="What is said, lettered as it is said, in the typeface and colours of your brand kit."
                onChange={(on) => set('captions', on)}
              />
              <Toggle
                checked={draft.voice}
                disabled={busy}
                label="A voice reads it"
                hint="One of the voices Orkosi offers. Never the voice of a real person."
                onChange={(on) => set('voice', on)}
              />
            </div>
          )}
          <div className="ok-field" data-series="brand">
            <span className="ok-field-label">Your brand on a piece</span>
            <div className="ss-two">
              <Toggle
                checked={draft.brand_logo}
                disabled={busy}
                label="Your logo on it"
                hint="The logo of your brand kit, set in a corner of a picture, a story or a narrated video. Never drawn by a model."
                onChange={(on) => set('brand_logo', on)}
              />
              {still && (
                <Toggle
                  checked={draft.picture_headline}
                  disabled={busy}
                  label="The headline on the picture"
                  hint="The headline of the piece, set on a picture or a story in your brand's typeface and colours. Never drawn by a model."
                  onChange={(on) => set('picture_headline', on)}
                />
              )}
              {filmed && (
                <Toggle
                  checked={draft.end_card}
                  disabled={busy}
                  label="A video ends on your brand"
                  hint="It closes on your logo, name and tagline. That is part of the length you chose, not added to it."
                  onChange={(on) => set('end_card', on)}
                />
              )}
            </div>
          </div>
          <Line
            label="Picture style"
            hint="Optional. Left empty, the pictures follow the picture style, colours and typeface of your brand kit."
          >
            <textarea
              className="textarea input"
              rows={2}
              maxLength={600}
              value={draft.picture_style}
              disabled={busy}
              onChange={(e) => set('picture_style', e.target.value)}
            />
          </Line>
        </Group>

        <Group icon="calendar-clock" title="When" hint={`${rhythmText({ every_days: draft.every_days, weekdays: draft.weekdays }, fmt)}.`}>
          <Line label="A piece every how many days" error={wrongAt('every_days')} hint="1 is every day, 2 every other day.">
            <input
              className="input ss-short"
              type="number"
              inputMode="numeric"
              min={range.min}
              max={range.max}
              value={draft.every_days}
              disabled={busy}
              onChange={(e) => set('every_days', e.target.value)}
            />
          </Line>
          <div className="ok-field">
            <span className="ok-field-label" id="ss-days">
              Only on these days
            </span>
            <div className="ss-days" role="group" aria-labelledby="ss-days">
              {WEEKDAYS.map((d) => {
                const on = draft.weekdays.includes(d.value);
                return (
                  <button
                    key={d.value}
                    type="button"
                    className={`ss-choice is-small ${on ? 'is-on' : ''}`}
                    aria-pressed={on}
                    disabled={busy}
                    data-weekday={d.value}
                    onClick={() => flip('weekdays', d.value)}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>
            <span className="muted">None chosen: any day of the week.</span>
          </div>
        </Group>

        <Group icon="send" title="Where it posts" hint="The accounts connected for this product.">
          {accounts.length === 0 ? (
            <div className="sa-note" role="status">
              <p>No account is connected yet. You can save the series now and choose its accounts once one is connected.</p>
              <span className="cm-actions">
                <button type="button" className="btn btn-sm" onClick={onConnect}>
                  Connect an account
                </button>
              </span>
            </div>
          ) : (
            <ul className="ss-rows" data-series="accounts">
              {accounts.map((a) => (
                <li key={a.id} data-account={a.id}>
                  <label className="ss-account">
                    <input
                      type="checkbox"
                      checked={draft.account_ids.includes(a.id)}
                      disabled={busy}
                      onChange={() => flip('account_ids', a.id)}
                    />
                    <NetworkMark id={a.network} size={16} />
                    <span className="ss-words">
                      <span>
                        {a.name || networkLabel(a.network)}
                        {a.name && <span className="muted"> · {networkLabel(a.network)}</span>}
                      </span>
                      {a.note && <span className="ss-warn">{a.note}</span>}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          {saidAt(refusal, 'accounts').map((message) => (
            <span key={message} className="ok-field-error" role="alert">
              {message}
            </span>
          ))}
        </Group>

        <Group icon="shield-check" title="How pieces go out">
          <div className="sa-modes" role="radiogroup" aria-label="How pieces go out">
            {MODES.map((m) => (
              <label key={m.value} className={`sa-mode ${draft.mode === m.value ? 'is-on' : ''}`}>
                <input
                  type="radio"
                  name="ss-mode"
                  value={m.value}
                  checked={draft.mode === m.value}
                  disabled={busy}
                  onChange={() => set('mode', m.value)}
                />
                <span className="sa-words">
                  <span>{m.label}</span>
                  <span className="muted">{m.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </Group>

        <Group
          icon="wallet"
          title="What it costs"
          hint="Each piece is charged when it is made, as anything you generate by hand is."
          data-series="cost"
          aria-busy={loading}
        >
          {!estimate && loading ? (
            <Skeleton card height={96} />
          ) : (
            <div className="ss-cost">
              <dl className="ss-figures">
                <div>
                  <dt>A week is expected to cost</dt>
                  <dd data-cost="week">{estimate?.credits_per_week == null ? 'Not priced' : fmt.money(estimate.credits_per_week)}</dd>
                  {piecesAWeek(estimate?.pieces_per_week, fmt) && <dd className="muted">{piecesAWeek(estimate.pieces_per_week, fmt)}</dd>}
                </div>
                <div>
                  <dt>A piece, on average</dt>
                  <dd data-cost="piece">{estimate?.credits_per_piece == null ? 'Not priced' : fmt.money(estimate.credits_per_piece)}</dd>
                </div>
              </dl>
              <ul className="ss-lines" data-series="cost-lines">
                {costLines(estimate, state, fmt).map((l) => (
                  <li key={l.id} data-medium={l.id}>
                    <span>
                      {l.label}
                      {l.seconds ? <span className="muted"> · {l.seconds} seconds</span> : null}
                    </span>
                    <span className="ss-price">{l.price}</span>
                    {l.blocked && <span className="ss-warn">{l.blocked}</span>}
                  </li>
                ))}
              </ul>
              {saidAt(refusal, 'cost').map((message) => (
                <span key={message} className="ok-field-error" role="alert">
                  {message}
                </span>
              ))}
            </div>
          )}
          <Line
            label="Weekly ceiling, in credits"
            error={wrongAt('weekly_ceiling_credits')}
            hint="The series makes no piece that would take the week above this. It starts again the week after."
          >
            <span className="ss-ceiling">
              <input
                className="input ss-short"
                type="number"
                inputMode="numeric"
                min={1}
                value={draft.weekly_ceiling_credits}
                disabled={busy}
                onChange={(e) => set('weekly_ceiling_credits', e.target.value)}
              />
              {suggested != null && String(suggested) !== String(draft.weekly_ceiling_credits) && (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  disabled={busy}
                  data-series="ceiling-suggested"
                  onClick={() => set('weekly_ceiling_credits', String(suggested))}
                >
                  Use {fmt.money(suggested)}
                </button>
              )}
            </span>
          </Line>
          <Toggle
            checked={draft.enabled}
            disabled={busy || (!included && !draft.enabled)}
            label="Make the pieces of this series on its days"
            hint="Off, the series is kept and makes nothing."
            onChange={(on) => set('enabled', on)}
          />
        </Group>
      </div>
    </Modal>
  );
}
