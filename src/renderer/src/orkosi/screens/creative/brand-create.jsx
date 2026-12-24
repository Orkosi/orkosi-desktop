/**
 * Creative › Create for my brand — every kind of picture and clip the two studios make, each with its sizes and its
 * price, and one press that opens the studio on it; then what the brand kit already holds at no cost.
 *
 *   GET /api/creative/images/options?product_slug=     `use_cases`: the pictures
 *   GET /api/creative/videos/options?product_slug=     `use_cases`: the clips
 */
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Icon, Load, Page, Panel, Picture, Rows, useLoad } from '../../kit.jsx';
import { formatOf } from './_briefs.js';
import { upTo } from './_requests.js';
import { IdeaStrip, LeadIns } from './r2-brand-ideas.jsx';
import './creative.css';

const FREE = [
  {
    id: 'social',
    page: 'brand-social',
    icon: 'share-2',
    title: 'Link preview cards',
    sub: 'The card people see when your link is shared, drawn from your brand kit.',
  },
  {
    id: 'icons',
    page: 'brand',
    icon: 'app-window',
    title: 'Favicons and app icons',
    sub: 'Every size a browser, phone or tab needs, cut from your logo mark.',
  },
  {
    id: 'logos',
    page: 'brand',
    icon: 'palette',
    title: 'Logo variants',
    sub: 'Lockup, mark, light and dark versions on your brand colours.',
  },
];

export default function BrandCreate() {
  const { product, go } = useOrkosi();
  const images = useLoad(() => api.get('/creative/images/options', { product_slug: product.slug }).then(itemOf), [product.slug]);
  const videos = useLoad(() => api.get('/creative/videos/options', { product_slug: product.slug }).then(itemOf), [product.slug]);
  return (
    <Page hint="Pick what you need. Every image and clip comes out in your logo, colours, type and tone. The price is shown before anything is charged.">
      <LeadIns />
      <Panel title="Images" hint="Ideas written from your brand and your product first; every kind of picture under them." flush>
        <Load state={images}>
          {(options) => (
            <>
              <IdeaStrip kind="image" options={options} />
              <Kinds options={options} page="image-generation" />
            </>
          )}
        </Load>
      </Panel>
      <Panel title="Videos" hint="Short clips with sound and your logo end-card, from one description." flush>
        <Load state={videos}>
          {(options) => (
            <>
              <IdeaStrip kind="video" options={options} />
              <Kinds options={options} page="video-generation" />
            </>
          )}
        </Load>
      </Panel>
      <Panel title="Already in your brand kit" hint="No credits." flush>
        <Rows items={FREE.map((f) => ({ ...f, right: <Icon name="chevron-right" size={12} /> }))} onOpen={(f) => go(f.page)} />
      </Panel>
    </Page>
  );
}

/** What of the brand a kind of piece carries: "your logo, colours and tone". */
function brandWords(brand) {
  const parts = [
    ['logo', 'logo'],
    ['palette', 'colours'],
    ['typography', 'type'],
    ['tone', 'tone'],
  ]
    .filter(([key]) => brand?.[key])
    .map(([, words]) => words);
  if (!parts.length) return '';
  return `your ${parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]}`;
}

function Kinds({ options, page }) {
  const { go } = useOrkosi();
  if (options.available === false)
    return <p className="ok-none muted">{options.unavailable_reason || 'This studio is not available right now.'}</p>;
  if (!options.use_cases?.length) return <p className="ok-none muted">Nothing on offer for this product yet.</p>;
  return options.use_cases.map((u) => {
    const example = u.examples?.[0];
    const sizes = (u.presets || []).map((id) => formatOf(id, (options.presets || []).find((p) => p.id === id)?.label));
    const brand = brandWords(u.brand);
    return (
      <div key={u.id} className="cr-make">
        <Picture src={example?.poster || example?.src} className="cr-make-picture" fallback={<Icon name="image" />} />
        <span className="cr-make-words">
          <strong>
            {u.label}
            {sizes.length > 1 && <span className="muted"> · set of {sizes.length}</span>}
          </strong>
          <span className="muted">{u.short}</span>
          <span className="muted">
            {[sizes.map((s) => `${s.label} ${s.ratio}`.trim()).join(', '), brand && `carries ${brand}`].filter(Boolean).join(' · ')}
          </span>
        </span>
        <span className="cr-make-end">
          <span className="muted">{upTo(u.credits)}</span>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            aria-label={`Create ${u.label}`}
            onClick={() => go(page, { use_case: u.id })}
          >
            Create
          </button>
        </span>
      </div>
    );
  });
}
