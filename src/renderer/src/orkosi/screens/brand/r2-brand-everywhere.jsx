/**
 * r2-brand-everywhere.jsx — "Your brand, everywhere" on the Brand kit: the kit tile (the product's own link preview,
 * else its colour and logo, with its colour, heading face and look as badges) and one tile per tool with the piece
 * made for this product, or a face in the kit's colour saying none was made yet and the way to make the first.
 * A clip loops without sound. The customer's colour and logo are painted only inside the `.r2b-face` preview box.
 *
 *   GET /api/customer-apps/:app/brand/showcase   { image, video, converts, product_slug, product_name }
 *   GET /api/media?product_slug=&kind=social_card   the product's own link preview card, when one was drawn
 */
import { call } from '../../../desktop.js';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Icon, Panel, Picture, Skeleton, fmt, useLoad, useMediaUrl } from '../../kit.jsx';
import { webPathOfLeftOut } from '../../nav.js';
import { TOOLS, fitOfPiece, inkFor, kitBadges, ownPiece } from './r2-brand-everywhere-model.js';
import './r2-brand-brand.css';

/** The kit's colour as a ground, the logo on it, a line of words: the one place the customer's colour is painted. */
function Face({ brand, children }) {
  const primary = brand?.colors?.primary;
  const ink = inkFor(primary);
  return (
    <span className="r2b-face" style={ink ? { background: primary, color: ink } : undefined} aria-hidden="true">
      {(brand?.logo_mark_url || brand?.logo_url) && (
        <Picture src={brand.logo_mark_url || brand.logo_url} alt="" fit="contain" className="bk-logo-picture" fallback={null} />
      )}
      <span className="r2b-face-words">{children}</span>
    </span>
  );
}

/** The product's own piece on a tile: a looping clip, or the picture. */
function Media({ item, label }) {
  const url = useMediaUrl();
  if (item.kind === 'video' && url(item.src))
    return (
      <video
        src={url(item.src)}
        poster={url(item.poster) || undefined}
        autoPlay
        muted
        loop
        playsInline
        preload="metadata"
        aria-label={label}
      />
    );
  return <Picture src={item.poster || item.src} alt={label} fit={fitOfPiece(item)} fallback={<Icon name="image" size={20} />} />;
}

function KitTile({ brand, card }) {
  const badges = kitBadges(brand);
  return (
    <div className="r2b-tile" data-tile="kit">
      <span className="r2b-top">
        {card ? (
          <Picture src={card} alt="Your link preview, drawn from this kit" fit="cover" fallback={<Icon name="image" size={20} />} />
        ) : (
          <Face brand={brand}>{brand?.name || 'Your brand'}</Face>
        )}
      </span>
      <div className="r2b-words">
        <h3>
          <Icon name="palette" size={14} /> Brand kit
        </h3>
        <span className="muted">
          {card ? 'Your link preview, drawn from this kit. ' : ''}The one source: logo, colours, type and the social look.
        </span>
        {badges.length > 0 && (
          <span className="r2b-badges">
            {badges.map((b) => (
              <Badge key={b.id}>
                {b.colour && <span className="r2b-dot" style={{ background: b.colour }} aria-hidden="true" />}
                {b.words}
              </Badge>
            ))}
          </span>
        )}
      </div>
    </div>
  );
}

function ToolTile({ tool, item, brand, loading }) {
  const { go } = useOrkosi();
  const made = item ? `Made for ${brand?.name || 'your product'}${item.made_at ? `, ${fmt.ago(item.made_at)}` : ''}.` : '';
  return (
    <div className="r2b-tile" data-tile={tool.id} data-render={loading ? 'loading' : item ? item.source || 'generated' : 'none'}>
      <span className="r2b-top">
        {loading ? (
          <Skeleton height={112} />
        ) : item ? (
          <Media item={item} label={made} />
        ) : (
          <Face brand={brand}>
            <Icon name={tool.icon} size={13} /> {tool.empty}
          </Face>
        )}
      </span>
      <div className="r2b-words">
        <h3>
          <Icon name={tool.icon} size={14} /> {tool.label}
        </h3>
        <span className="muted">{item ? `${made} ${tool.pitch}` : tool.pitch}</span>
        <button type="button" className="btn btn-sm" onClick={() => go(tool.page)}>
          {item ? 'Open with this kit' : tool.first} <Icon name="arrow-right" size={12} />
        </button>
      </div>
    </div>
  );
}

/** @param {{ base: string, brand: any }} props */
export function Everywhere({ base, brand }) {
  const { origin, product } = useOrkosi();
  const made = useLoad(() => api.get(`${base}/brand/showcase`).then(itemOf), [base]);
  // (the product's own link preview card, light, when the kit has drawn one; nothing is drawn for this tile)
  const cards = useLoad(() => api.get('/media', { product_slug: product.slug, kind: 'social_card', limit: 12 }), [product.slug]);
  const card = listOf(cards.data, 'items').find((m) => m.variant === 'og' && m.theme !== 'dark' && m.url)?.url || null;
  const showcase = made.error ? null : made.data;
  // (the design canvas is a page of the website, not of the app: drawing on a board happens in the browser)
  const canvas = `${origin}${webPathOfLeftOut('brand-canvas', product)}`;
  return (
    <Panel
      title="Your brand, everywhere"
      actions={
        <button type="button" className="btn btn-sm" title={canvas} onClick={() => call('open:external', canvas).catch(() => {})}>
          <Icon name="pen-tool" /> Open the design canvas in your browser <Icon name="external-link" size={12} />
        </button>
      }
    >
      <p className="muted r2b-intro">
        Social cards, ads, pictures and clips all read from this one kit. Change a colour, a logo or the look here and every tool makes its
        next piece in it. A tile shows the piece made for {brand?.name || 'your product'}; until there is one it shows the kit itself and
        the way to the first.
      </p>
      <div className="r2b-tiles">
        <KitTile brand={brand} card={card} />
        {TOOLS.map((tool) => (
          <ToolTile key={tool.id} tool={tool} item={ownPiece(showcase, tool.id)} brand={brand} loading={made.loading && !made.data} />
        ))}
      </div>
    </Panel>
  );
}
