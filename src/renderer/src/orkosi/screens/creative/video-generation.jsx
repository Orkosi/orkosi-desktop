/**
 * Creative › Video generation — a clip in the product's brand: pick what it is for, its look, format, length, voice and
 * music, see the price, create. An actor ad (a presenter who speaks a script) has its own tab, a clip made from the person's own
 * file another, the clips made so far a third.
 *
 *   GET  /api/creative/videos/options?product_slug=     goals fitted to the plan, voices, music, languages, prices
 *   POST /api/creative/videos/estimate                  the most a request can cost, and what the plan refuses
 *   POST /api/creative/videos                           starts one
 *   GET  /api/creative/videos?product_slug=             the clips made so far
 *   GET  /api/media?product_slug=&kind=generated        pictures a clip can open on (_pick-picture.jsx)
 *   and, on one clip, the routes of _piece.jsx; for an actor ad, those of _actor.jsx;
 *   for a clip made from the person's own file, those of _own-clip.jsx and _own-file.jsx
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Columns, Field, Icon, Panel, Toggle, useLoad } from '../../kit.jsx';
import { ActorAd } from './_actor.jsx';
import { LOOKS, lookSkipped } from './_briefs.js';
import { OwnClip } from './_own-clip.jsx';
import { PickPicture } from './_pick-picture.jsx';
import { Choice, Formats, PlanNote, Tiles, usePrice } from './_parts.jsx';
import { formFor, formatsFor, goalForUseCase, goalOf, isReady, kitReady, upTo, caseOf, videoBody, videoPrice } from './_requests.js';
import { Studio, useMake } from './_studio.jsx';
import { Sound } from './_sound.jsx';

export default function VideoGeneration() {
  const { product, params } = useOrkosi();
  const options = useLoad(
    () => api.get('/creative/videos/options', { product_slug: product.slug, app_id: product.appId }).then(itemOf),
    [product.slug, product.appId],
  );
  return (
    <Studio
      kind="video"
      options={options}
      appId={product.appId}
      tabs={[
        { id: 'actor', label: 'Actor ad' },
        { id: 'own', label: 'From your own file' },
      ]}
      extra={{
        actor: (made) => <ActorAd appId={product.appId} languages={options.data.languages} inputs={options.data.inputs} onMade={made} />,
        own: (made) => <OwnClip options={options.data} onMade={made} />,
      }}
    >
      {(made) => (
        <NewClip
          key={`${product.slug}:${params.use_case || ''}:${params.brief || ''}`}
          options={options.data}
          appId={product.appId}
          useCaseId={params.use_case}
          opening={params}
          onMade={made}
        />
      )}
    </Studio>
  );
}

const SKIPPED = {
  site: 'Made from your live site: your own pages, set in your brand kit. A look changes nothing here.',
  screen: 'It shows your product on its own screen, so a look would repaint a screen that is not yours.',
};
const planLines = (goal) => (goal?.plan?.locked ? goal.plan.reasons : goal?.plan?.changes) || [];

/** `opening`: what the page was opened with; an idea of Create for my brand brings its `brief` and `preset` */
function NewClip({ options, appId, useCaseId, opening = {}, onMade }) {
  const { product } = useOrkosi();
  const { make, busy, asking } = useMake('video');
  const [form, setForm] = useState(() => {
    const useCase = caseOf(options, useCaseId) || undefined;
    const base = formFor('video', options, {
      goal: useCaseId ? goalForUseCase(options, useCaseId) : (options.goals || []).find((g) => !g.plan?.locked) || options.goals?.[0],
      useCase,
    });
    const shapes = formatsFor(options, useCase).list;
    return {
      ...base,
      ...(opening.brief ? { brief: String(opening.brief) } : {}),
      ...(opening.preset && shapes.some((f) => f.id === opening.preset) ? { formats: [opening.preset] } : {}),
    };
  });
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const goal = goalOf(options, form.goal);
  const useCase = caseOf(options, form.use_case);
  const riding = useCase && useCase.id !== goal?.use_case;
  const skipped = lookSkipped(useCase);
  const formats = formatsFor(options, useCase);
  const quality = (options.qualities || []).find((q) => q.id === form.quality);
  const lengths = [...new Set([...(quality?.durations || options.durations || []), Number(form.seconds)])].sort((a, b) => a - b);
  const locked = !riding && goal?.plan?.locked === true;
  const price = usePrice('video', locked ? null : [videoPrice(form, options, product.slug)]);
  const ready = isReady(form);

  const create = async () =>
    onMade(await make([videoBody(form, options, { slug: product.slug, appId })], price.credits, 'A clip takes a few minutes.'));
  const setShot = (i, words) => set({ shots: form.shots.map((s, n) => (n === i ? words : s)) });

  return (
    <div className="ok-stack">
      {asking}
      <Panel title="What is it for?" hint={riding ? `${useCase.label}. ${useCase.short}` : undefined}>
        <Tiles
          small
          label="What is it for?"
          value={riding ? null : form.goal}
          onPick={(id) => setForm((f) => formFor('video', options, { goal: goalOf(options, id), look: f.look }))}
          items={(options.goals || []).map((g) => ({
            id: g.id,
            label: g.label,
            short: g.short,
            picture: caseOf(options, g.use_case)?.examples?.[0]?.poster || '',
            icon: 'pencil-line',
            note: g.plan?.locked ? 'On a higher plan' : '',
          }))}
        />
      </Panel>
      <Columns wide>
        <Panel title="The clip">
          {skipped ? (
            <p className="muted">{SKIPPED[skipped]}</p>
          ) : (
            <Field label="Look">
              <Choice
                value={form.look}
                onChange={(look) => set({ look })}
                items={LOOKS.map((l) => ({ id: l.id, label: `${l.label}. ${l.short}` }))}
              />
            </Field>
          )}
          <div className="ok-field">
            <span className="ok-field-label">Format</span>
            <Formats
              list={formats.list}
              picked={formats.fixed ? formats.list.map((f) => f.id) : form.formats}
              onPick={(id) => !formats.fixed && set({ formats: [id] })}
            />
            {formats.fixed && (
              <span className="muted">This kind of video comes in the format{formats.list.length > 1 ? 's' : ''} shown.</span>
            )}
          </div>
          {form.shots ? (
            <div className="ok-field">
              <span className="ok-field-label">Shots</span>
              {form.shots.map((words, i) => (
                <div key={i} className="cr-shot">
                  <span>{i + 1}</span>
                  <textarea
                    className="input"
                    rows={2}
                    value={words}
                    aria-label={`Shot ${i + 1}`}
                    placeholder="What is seen in this shot"
                    onChange={(e) => setShot(i, e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    aria-label={`Remove shot ${i + 1}`}
                    disabled={form.shots.length <= 2}
                    onClick={() => set({ shots: form.shots.filter((_, n) => n !== i) })}
                  >
                    <Icon name="x" />
                  </button>
                </div>
              ))}
              <div className="row">
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={form.shots.length >= (options.max_shots || 6)}
                  onClick={() => set({ shots: [...form.shots, ''] })}
                >
                  <Icon name="plus" /> Add a shot
                </button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => set({ shots: null })}>
                  One brief instead
                </button>
              </div>
            </div>
          ) : (
            <>
              <Field
                label="Brief"
                hint={
                  !form.use_case
                    ? 'Say what the clip should show.'
                    : form.beats > 1
                      ? `One description: Orkosi splits it into ${form.beats} shots.`
                      : 'Written from your brand kit and your product. Change anything.'
                }
              >
                <textarea
                  className="input"
                  rows={5}
                  maxLength={options.prompt_max || 1500}
                  value={form.brief}
                  placeholder={useCase?.placeholder || goal?.placeholder || 'A slow pan across our workspace in the morning light'}
                  onChange={(e) => set({ brief: e.target.value })}
                />
              </Field>
              {!form.use_case && options.stitching_available !== false && (
                <div className="row">
                  <button type="button" className="btn btn-sm" onClick={() => set({ shots: [form.brief, ''] })}>
                    Write it shot by shot
                  </button>
                </div>
              )}
            </>
          )}
          {!skipped && (
            <PickPicture
              label="Opens on"
              inputs={options.inputs}
              value={form.first_frame}
              onChange={(first_frame) => set({ first_frame })}
            />
          )}
        </Panel>
        <div className="ok-stack">
          <Panel title="Length and quality">
            <div className="ok-form-row">
              <Field label="Quality" hint={quality?.description}>
                <Choice
                  value={form.quality}
                  onChange={(id) => {
                    const next = options.qualities.find((q) => q.id === id);
                    const list = next?.durations || [];
                    // (a length this quality does not render becomes the longest it does; a video from the site has its own)
                    const seconds =
                      skipped === 'site' || !list.length || list.includes(Number(form.seconds)) ? form.seconds : Math.max(...list);
                    set({ quality: id, seconds });
                  }}
                  items={(options.qualities || []).map((q) => ({ id: q.id, label: q.label }))}
                />
              </Field>
              <Field label={form.shots || form.beats > 1 ? 'Seconds for each shot' : 'Seconds'}>
                {skipped === 'site' ? (
                  <input className="input" value={form.seconds} readOnly />
                ) : (
                  <Choice
                    value={form.seconds}
                    onChange={(v) => set({ seconds: Number(v) })}
                    items={lengths.map((n) => ({ id: n, label: String(n) }))}
                  />
                )}
              </Field>
            </div>
            <Toggle
              label="In my brand"
              hint={
                kitReady(options)
                  ? 'Your colours, type and tone lead the clip.'
                  : 'This product has no brand kit yet. Set it on the Brand kit page.'
              }
              checked={form.brand}
              disabled={!kitReady(options)}
              onChange={(brand) => set({ brand })}
            />
            {skipped !== 'site' && (
              <>
                <Toggle
                  label="Close on my end card"
                  hint="Your logo, name and tagline for the last two seconds. Free."
                  checked={form.brand && form.end_card}
                  disabled={!form.brand}
                  onChange={(end_card) => set({ end_card })}
                />
                <Toggle
                  label="Logo in the corner"
                  hint="Your real logo in a corner of every scene, never redrawn."
                  checked={form.brand && form.logo}
                  disabled={!form.brand}
                  onChange={(logo) => set({ logo })}
                />
              </>
            )}
          </Panel>
          <Sound form={form} set={set} options={options} />
        </div>
      </Columns>
      {locked ? (
        <PlanNote lines={planLines(goal).length ? planLines(goal) : [`${goal.label} is on a higher plan.`]} />
      ) : (
        <PlanNote lines={price.error ? [price.error.message] : price.blocked} plans={!price.error || price.error.status === 402} />
      )}
      <div className="cr-bar">
        <button type="button" className="btn btn-primary" disabled={busy || !ready || locked || price.blocked.length > 0} onClick={create}>
          <Icon name={busy ? 'loader-circle' : 'sparkles'} className={busy ? 'spin' : ''} /> Create the clip
        </button>
        <span className="muted" role="status">
          {!ready
            ? 'Say what the clip should show first.'
            : price.loading
              ? 'Working out the price…'
              : upTo(price.credits) && `Costs ${upTo(price.credits)}`}
        </span>
      </div>
    </div>
  );
}
