/**
 * Creative › Image generation — a picture in the product's brand: pick what it is for, its look and its format, read
 * the brief Orkosi wrote (and change it), see the price, create. The pictures made so far are on the other tab.
 *
 *   GET  /api/creative/images/options?product_slug=     goals, kinds of picture, formats, qualities, the brand, prices
 *   POST /api/creative/images/estimate                  the most a request can cost
 *   POST /api/creative/images                           starts one (a set is one request for each format)
 *   GET  /api/creative/images?product_slug=             the pictures made so far
 *   and, on one picture, the routes of _piece.jsx
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Columns, Field, Icon, Panel, Toggle, useLoad } from '../../kit.jsx';
import { LOOKS, briefFor } from './_briefs.js';
import { Choice, Formats, PlanNote, Tiles, usePrice } from './_parts.jsx';
import { formFor, formatsFor, goalForUseCase, goalOf, imageBodies, imagePrices, isReady, kitReady, upTo, caseOf } from './_requests.js';
import { Studio, useMake } from './_studio.jsx';

export default function ImageGeneration() {
  const { product, params } = useOrkosi();
  const options = useLoad(
    () => api.get('/creative/images/options', { product_slug: product.slug, app_id: product.appId }).then(itemOf),
    [product.slug, product.appId],
  );
  return (
    <Studio kind="image" options={options} appId={product.appId}>
      {(made) => (
        <NewPicture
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

/** `opening`: what the page was opened with; an idea of Create for my brand brings its `brief` and `preset` */
function NewPicture({ options, appId, useCaseId, opening = {}, onMade }) {
  const { product, go } = useOrkosi();
  const { make, busy, asking } = useMake('image');
  const [form, setForm] = useState(() => ({
    ...formFor('image', options, {
      goal: useCaseId ? goalForUseCase(options, useCaseId) : options.goals?.[0],
      useCase: caseOf(options, useCaseId) || undefined,
    }),
    ...(opening.brief ? { brief: String(opening.brief) } : {}),
    ...(opening.preset && (options.presets || []).some((p) => p.id === opening.preset) ? { formats: [opening.preset] } : {}),
  }));
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const goal = goalOf(options, form.goal);
  const useCase = caseOf(options, form.use_case);
  const riding = useCase && useCase.id !== goal?.use_case; // a kind of picture no goal stands for, named by itself
  const formats = formatsFor(options, useCase);
  const price = usePrice('image', form.formats.length ? imagePrices(form, product.slug) : null);
  const count = form.formats.length * form.variations;

  const create = async () => onMade(await make(imageBodies(form, options, { slug: product.slug, appId }), price.credits));
  const pickFormat = (id) => {
    const has = form.formats.includes(id);
    // (one format always stays picked: a picture has a shape)
    if (has && form.formats.length === 1) return;
    set({ formats: has ? form.formats.filter((f) => f !== id) : [...form.formats, id] });
  };

  return (
    <div className="ok-stack">
      {asking}
      <Panel title="What is it for?" hint={riding ? `${useCase.label}. ${useCase.short}` : undefined}>
        <Tiles
          small
          label="What is it for?"
          value={riding ? null : form.goal}
          onPick={(id) => setForm((f) => formFor('image', options, { goal: goalOf(options, id), look: f.look }))}
          items={(options.goals || []).map((g) => ({
            id: g.id,
            label: g.label,
            short: g.short,
            picture: caseOf(options, g.use_case)?.examples?.[0]?.src || '',
            icon: 'pencil-line',
          }))}
        />
      </Panel>
      <Columns wide>
        <Panel title="The picture">
          <Field label="Look">
            <Choice
              value={form.look}
              onChange={(look) => set({ look })}
              items={LOOKS.map((l) => ({ id: l.id, label: `${l.label}. ${l.short}` }))}
            />
          </Field>
          <div className="ok-field">
            <span className="ok-field-label">Format</span>
            <Formats list={formats.list} picked={form.formats} onPick={pickFormat} />
            <span className="muted">Pick more than one to get the same idea in each size.</span>
          </div>
          <Field
            label="Brief"
            hint={
              form.goal === 'custom' && !riding
                ? 'Say what the picture should show.'
                : 'Written from your brand kit and your product. Change anything.'
            }
          >
            <textarea
              className="input"
              rows={5}
              maxLength={options.prompt_max || 2000}
              value={form.brief}
              placeholder={
                useCase?.placeholder ||
                goal?.placeholder ||
                'A small team planning their week on a bright kitchen table, laptop open, morning light'
              }
              onChange={(e) => set({ brief: e.target.value })}
            />
          </Field>
          {form.use_case && form.brief !== briefFor('image', goal, useCase, options.idea_seed) && (
            <div className="row">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => set({ brief: briefFor('image', goal, useCase, options.idea_seed) })}
              >
                <Icon name="undo-2" /> Write it again for me
              </button>
            </div>
          )}
        </Panel>
        <Panel title="Options">
          <div className="ok-form-row">
            <Field label="Quality">
              <Choice
                value={form.quality}
                onChange={(quality) => set({ quality })}
                items={(options.qualities || []).map((q) => ({
                  id: q.id,
                  label: q.credits_per_image ? `${q.label}, about ${q.credits_per_image} credits each` : q.label,
                }))}
              />
            </Field>
            <Field label="Versions of each">
              <Choice
                value={form.variations}
                onChange={(v) => set({ variations: Number(v) })}
                items={Array.from({ length: options.max_variations || 4 }, (_, i) => ({ id: i + 1, label: String(i + 1) }))}
              />
            </Field>
          </div>
          <Toggle
            label="In my brand"
            hint={
              kitReady(options)
                ? 'Your colours, type and tone lead the picture.'
                : 'This product has no brand kit yet. Set it on the Brand kit page.'
            }
            checked={form.brand}
            disabled={!kitReady(options)}
            onChange={(brand) => set({ brand })}
          />
          <Toggle
            label="Logo in the corner"
            hint="Your real logo in a corner of the picture. We place the file from your brand kit, so it is never redrawn."
            checked={form.brand && form.logo}
            disabled={!form.brand}
            onChange={(logo) => set({ logo })}
          />
          {!kitReady(options) && (
            <div className="row">
              <button type="button" className="btn btn-sm" onClick={() => go('brand')}>
                Open Brand kit
              </button>
            </div>
          )}
        </Panel>
      </Columns>
      <PlanNote lines={price.error ? [price.error.message] : price.blocked} plans={!price.error || price.error.status === 402} />
      <div className="cr-bar">
        <button type="button" className="btn btn-primary" disabled={busy || !isReady(form) || price.blocked.length > 0} onClick={create}>
          <Icon name={busy ? 'loader-circle' : 'sparkles'} className={busy ? 'spin' : ''} />{' '}
          {count === 1 ? 'Create the picture' : `Create ${count} pictures`}
        </button>
        <span className="muted" role="status">
          {!isReady(form)
            ? 'Say what the picture should show first.'
            : price.loading
              ? 'Working out the price…'
              : upTo(price.credits) && `Costs ${upTo(price.credits)}`}
        </span>
      </div>
    </div>
  );
}
