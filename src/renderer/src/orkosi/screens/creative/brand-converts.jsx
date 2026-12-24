/**
 * Creative › Creative that converts — two ways to an ad that sells. Templates: pick a finished piece, pick a format,
 * create it in your brand. Angles: pick where the ad runs, how it is told and how long it is, get the angles written
 * from the brand kit, and film the one that fits.
 *
 *   GET  /api/creative/images/options · /videos/options   what this product and this plan can be made, and the prices
 *   POST /api/creative/images/estimate · /videos/estimate the most a template can cost in a format
 *   POST /api/creative/images · /videos                   creates it; the result opens on its studio's page
 *   and, for the angles, the routes of _angles.jsx
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Columns, Icon, Load, Page, Panel, Picture, Tabs, useLoad } from '../../kit.jsx';
import { Angles } from './_angles.jsx';
import { formatOf, lookSkipped } from './_briefs.js';
import { Clip, Formats, PlanNote, usePrice } from './_parts.jsx';
import { goalForUseCase, imageBodies, imagePrices, isReady, upTo, caseOf, videoBody, videoPrice } from './_requests.js';
import { useMake } from './_studio.jsx';
import { TEMPLATES, clipOf, exampleOf, formOfTemplate, templateOf } from './_templates.js';
import { TemplateTiles } from './r2-brand-templates.jsx';

const VIEWS = [
  { id: 'all', label: 'All templates' },
  { id: 'image', label: 'Pictures' },
  { id: 'video', label: 'Clips' },
  { id: 'angles', label: 'Angles' },
];

export default function BrandConverts() {
  const { product, params } = useOrkosi();
  const [view, setView] = useState(params.view || 'all');
  const [open, setOpen] = useState(params.template || null);
  // what each studio offers this product: a template's tile says what it still needs from the product
  const images = useLoad(() => api.get('/creative/images/options', { product_slug: product.slug }).then(itemOf), [product.slug]);
  const videos = useLoad(() => api.get('/creative/videos/options', { product_slug: product.slug }).then(itemOf), [product.slug]);
  const template = templateOf(open);
  if (template) return <Template key={open} template={template} appId={product.appId} onBack={() => setOpen(null)} />;
  const count = (id) => TEMPLATES.filter((t) => id === 'all' || t.kind === id).length;
  return (
    <Page hint={view === 'angles' ? undefined : 'Pick a template and a format. It is made with your logo, your colours and your words.'}>
      <Tabs label="Show" items={VIEWS.map((v) => (v.id === 'angles' ? v : { ...v, count: count(v.id) }))} value={view} onChange={setView} />
      {view === 'angles' ? (
        <Angles appId={product.appId} />
      ) : (
        <>
          <TemplateTiles
            templates={TEMPLATES.filter((t) => view === 'all' || t.kind === view)}
            studios={{ image: images.data || null, video: videos.data || null }}
            onPick={setOpen}
          />
          <p className="muted cr-words">
            Every picture and clip above is real: Orkosi made it for itself with that template. Yours shows your own product, in your logo,
            colours and type.
          </p>
        </>
      )}
    </Page>
  );
}

function Template({ template, appId, onBack }) {
  const { product } = useOrkosi();
  const video = template.kind === 'video';
  const options = useLoad(
    () => api.get(video ? '/creative/videos/options' : '/creative/images/options', { product_slug: product.slug }).then(itemOf),
    [product.slug, video],
  );
  return (
    <Page title={template.label} hint={template.short} back={{ label: 'All templates', onClick: onBack }}>
      <Columns wide>
        <Panel title="The one Orkosi made for itself" hint="Yours comes out in your own brand.">
          <div className="cr-example">
            {video ? (
              <Clip src={clipOf(template)} poster={exampleOf(template)} label={template.label} />
            ) : (
              <Picture
                src={exampleOf(template)}
                alt={template.label}
                className="cr-full"
                fit="contain"
                fallback={<Icon name="image" size={22} />}
              />
            )}
          </div>
        </Panel>
        <Load state={options}>{(o) => <Create template={template} options={o} appId={appId} />}</Load>
      </Columns>
    </Page>
  );
}

function Create({ template, options, appId }) {
  const { product, go } = useOrkosi();
  const { make, busy, asking } = useMake(template.kind);
  const [format, setFormat] = useState(template.formats[0]);
  const video = template.kind === 'video';
  const form = options.available === false ? null : formOfTemplate(template, format, options);
  const goal = goalForUseCase(options, template.use_case);
  const locked = goal?.use_case === template.use_case && goal?.plan?.locked === true;
  const price = usePrice(
    template.kind,
    !form || locked ? null : video ? [videoPrice(form, options, product.slug)] : imagePrices(form, product.slug),
  );
  if (options.available === false)
    return <PlanNote lines={[options.unavailable_reason || 'This studio is not available right now.']} plans={false} />;
  if (!form) return <PlanNote lines={[`This ${video ? 'clip' : 'picture'} is not on offer for this product yet.`]} plans={false} />;

  const create = async () => {
    const who = { slug: product.slug, appId };
    const rows = await make(
      video ? [videoBody(form, options, who)] : imageBodies(form, options, who),
      price.credits,
      video ? 'A clip takes a few minutes.' : '',
    );
    // (the result is followed on its studio's page, beside everything else made there)
    if (rows?.length) go(video ? 'video-generation' : 'image-generation', { generation: rows[0].id });
  };
  const site = lookSkipped(caseOf(options, template.use_case)) === 'site';
  const n = video ? 1 : form.variations;
  return (
    <Panel title="Make yours">
      {asking}
      <div className="ok-field">
        <span className="ok-field-label">Format</span>
        <Formats list={template.formats.map((id) => formatOf(id))} picked={[format]} onPick={setFormat} />
        {template.formats.length === 1 && <span className="muted">This one comes in one format.</span>}
      </div>
      {site && <p className="muted">Made from your live site, so publish your product first.</p>}
      {isReady(form) ? (
        <details>
          <summary>What Orkosi is asked for</summary>
          <p className="cr-words muted">{form.brief}</p>
        </details>
      ) : (
        <PlanNote
          lines={['There is not enough about your product to write this one yet. Add a tagline and a description first.']}
          plans={false}
        />
      )}
      <PlanNote
        lines={
          locked
            ? [`${template.label} is on a higher plan.`, ...(goal.plan.reasons || [])]
            : price.error
              ? [price.error.message]
              : price.blocked
        }
        plans={!price.error || price.error.status === 402}
      />
      <div className="cr-bar">
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || locked || !isReady(form) || price.blocked.length > 0}
          onClick={create}
        >
          <Icon name={busy ? 'loader-circle' : 'sparkles'} className={busy ? 'spin' : ''} /> {n > 1 ? `Create ${n} versions` : 'Create'}
        </button>
        <span className="muted" role="status">
          {price.loading ? 'Working out the price…' : upTo(price.credits) && `Costs ${upTo(price.credits)}`}
        </span>
      </div>
    </Panel>
  );
}
