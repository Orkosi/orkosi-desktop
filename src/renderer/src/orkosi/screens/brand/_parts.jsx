/**
 * _parts.jsx — what the brand pages share: the product's app row (its brand routes are keyed by it), who may change the
 * brand, and the previews. The customer's own colours, typefaces and logo are drawn ONLY inside these bounded previews
 * (a swatch, a logo tile, a type sample); the app around them keeps its own look.
 */
import { useOrkosi } from '../../context.js';
import { Empty, Icon, Picture } from '../../kit.jsx';
import './brand.css';

/**
 * Its content with the base path of the product's brand routes, `/customer-apps/<app id>`, where the id is the app's,
 * not the product's. A product with no app yet has no brand kit to show.
 */
export function WithBase({ children }) {
  const { product } = useOrkosi();
  if (!product.appId)
    return (
      <Empty icon="palette" title="No brand kit yet">
        The brand kit appears once this product is set up.
      </Empty>
    );
  return children(`/customer-apps/${product.appId}`);
}

export const useCanEdit = () => ['owner', 'admin'].includes(useOrkosi().role);
export const ADMIN_ONLY = 'Only an admin of this workspace can change the brand.';

const isColour = (v) => /^#[0-9a-f]{3,8}$/i.test(String(v || ''));
export const isHex = (v) => /^#[0-9a-f]{6}$/i.test(String(v || ''));

/** One colour of the customer's, with its value beside it. */
export function Swatch({ value, label }) {
  if (!isColour(value)) return null;
  return (
    <span className="bk-swatch">
      <span className="bk-swatch-colour" style={{ background: value }} aria-hidden="true" />
      <span>
        {label && <span className="muted">{label} </span>}
        <span className="mono">{String(value).toUpperCase()}</span>
      </span>
    </span>
  );
}

/** The logo on a ground of its own, light or dark, whatever the app's theme is: a logo is drawn for one of the two. */
export const LogoTile = ({ src, alt, ground = 'light', small = false }) => (
  <span className={`bk-logo is-${ground} ${small ? 'is-small' : ''}`}>
    <Picture src={src} alt={alt} fit="contain" className="bk-logo-picture" fallback={<Icon name="image" size={20} />} />
  </span>
);

const family = (name) => (name ? `"${String(name).replace(/["\\;{}<>]/g, '')}", sans-serif` : undefined);

/** A few words in a look: its ground, its ink, its two typefaces and its button, in one bounded box. */
export function LookSample({ tokens = {}, heading, body, weight, radius, words = 'A headline in this look' }) {
  return (
    <span className="bk-sample" style={{ background: tokens.bg, color: tokens.text, borderColor: tokens.border }} aria-hidden="true">
      <span className="bk-sample-head" style={{ fontFamily: family(heading), fontWeight: weight || 700 }}>
        {words}
      </span>
      <span style={{ fontFamily: family(body), color: tokens.textMuted }}>Words under it, as they are read.</span>
      <span className="bk-sample-row">
        <span
          className="bk-sample-button"
          style={{ background: tokens.primary, color: tokens.onPrimary, borderRadius: Math.min(20, Number(radius) || 0) }}
        >
          Button
        </span>
        <span className="bk-dot" style={{ background: tokens.accent }} />
        <span className="bk-dot" style={{ background: tokens.secondary }} />
        <span className="bk-dot" style={{ background: tokens.surface }} />
      </span>
    </span>
  );
}

export const TypeSample = ({ heading, body }) => (
  <div className="bk-type" aria-label="How the two typefaces look together">
    <span className="bk-type-head" style={{ fontFamily: family(heading) }}>
      {heading || 'Heading'}
    </span>
    <span style={{ fontFamily: family(body) }}>{body || 'Body'}: the quick brown fox jumps over the lazy dog.</span>
  </div>
);

/** A file of the person's as the JSON routes take it: `{ file_name, content_type, data_base64 }`. */
export function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('The file could not be read.'));
    reader.onload = () =>
      resolve({ file_name: file.name, content_type: file.type, data_base64: String(reader.result).split(',')[1] || '' });
    reader.readAsDataURL(file);
  });
}

/**
 * A button that asks for a file. `accept` is what the server takes; a file over `max` bytes is refused before it
 * is sent. With `multiple`, `onFile` is given the list.
 */
export function PickFile({ label, small = false, accept, max = Infinity, multiple = false, disabled, onFile, onTooBig }) {
  return (
    <label className={`btn ${small ? 'btn-sm' : ''} bk-file ${disabled ? 'is-off' : ''}`} aria-disabled={disabled ? 'true' : undefined}>
      <Icon name="upload" /> {label}
      <input
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        aria-label={label}
        onChange={(e) => {
          const files = [...(e.target.files || [])];
          const [file] = files;
          e.target.value = '';
          if (!file) return;
          if (multiple) onFile(files);
          else if (file.size > max) onTooBig();
          else onFile(file);
        }}
      />
    </label>
  );
}

/** Choices as pictures with a name: looks, picture worlds, layouts, social card looks. */
export function PickCards({ items, value, onPick, label, disabled }) {
  return (
    <div className="bk-cards" role="group" aria-label={label}>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          className="bk-card"
          aria-pressed={value === item.id}
          disabled={disabled}
          onClick={() => onPick(item.id)}
        >
          {item.show || <Picture src={item.picture} className="bk-card-picture" fallback={<Icon name="image" size={18} />} />}
          <span className="bk-card-words">
            <strong>{item.label}</strong>
            {item.hint && <span className="muted">{item.hint}</span>}
            {item.badge}
          </span>
        </button>
      ))}
    </div>
  );
}

export const credits = (n) => `${Math.round(Number(n)).toLocaleString()} ${Math.round(Number(n)) === 1 ? 'credit' : 'credits'}`;
/** What a task billed in credits usually costs, from an estimate `{ credits, low, high }`. */
export function taskPrice(e) {
  if (!e || !(Number(e.credits) > 0)) return 'It is billed on what it actually uses; the amount shows on the task once it runs.';
  const range =
    Number(e.low) > 0 && Number(e.high) > Number(e.low) ? ` (between ${Math.round(e.low).toLocaleString()} and ${credits(e.high)})` : '';
  return `It usually costs about ${credits(e.credits)}${range}.`;
}
