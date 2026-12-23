/**
 * _preview.jsx — a widget as a visitor sees it: a small drawing of the CUSTOMER's page in a box of its own, made from
 * the widget's settings and the product's colour. Nothing here is a web page, and none of these colours reach the app.
 */
import { Icon } from '../../kit.jsx';
import { settingsOf } from './_words.js';

/** Black or white, whichever is read on the product's own colour. */
function inkOn(colour) {
  const hex = /^#([0-9a-f]{6})$/i.exec(String(colour || ''))?.[1];
  if (!hex) return 'white';
  const [r, g, b] = [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 160 ? 'black' : 'white';
}

const Bars = ({ n = 3 }) => Array.from({ length: n }, (_, i) => <span key={i} className="wg-bar" />);

const DRAW = {
  messenger: (s, brand) => (
    <div className={`wg-corner is-${s.position}`}>
      <div className="wg-card">
        <p>{s.greeting}</p>
      </div>
      <span className="wg-bubble" style={brand}>
        <Icon name="message-square-text" size={18} />
      </span>
    </div>
  ),
  'cookie-consent': (s, brand) =>
    s.cookiescript_id ? (
      <div className="wg-corner is-bottom">
        <div className="wg-card">Your CookieScript banner shows here instead of the one of Orkosi.</div>
      </div>
    ) : (
      <div className={`wg-corner is-${s.position}`}>
        <div className={`wg-card ${s.size === 'compact' ? 'is-compact' : ''}`}>
          {s.size === 'compact' ? (
            <p>{s.compact_message}</p>
          ) : (
            <>
              <strong>{s.title}</strong>
              <p>{s.message}</p>
            </>
          )}
          <div className="wg-buttons">
            <span className="wg-button" style={brand}>
              {s.accept}
            </span>
            <span className="wg-button">{s.decline}</span>
          </div>
        </div>
      </div>
    ),
  'offer-popup': (s, brand) => (
    <div className="wg-middle">
      <div className="wg-card">
        <strong>{s.headline || 'Your headline'}</strong>
        {s.body && <p>{s.body}</p>}
        {s.collectEmail && <span className="wg-input">E-mail address</span>}
        <div className="wg-buttons">
          <span className="wg-button" style={brand}>
            {s.cta}
          </span>
          <span className="wg-button is-plain">{s.dismiss}</span>
        </div>
      </div>
    </div>
  ),
  contact: (s, brand) => (
    <div className="wg-middle">
      <div className="wg-card">
        <strong>Contact</strong>
        {['Name', 'E-mail', 'Message'].map((name) => (
          <span key={name} className={`wg-input ${name === 'Message' ? 'is-tall' : ''}`}>
            {name}
          </span>
        ))}
        <span className="wg-button" style={brand}>
          Send
        </span>
      </div>
    </div>
  ),
  bookings: (s, brand) => (
    <div className="wg-corner is-bottom-right">
      <span className="wg-button" style={brand}>
        <Icon name="calendar-check" size={14} /> Book now
      </span>
    </div>
  ),
  blog: () => (
    <div className="wg-articles">
      {[1, 2].map((n) => (
        <div key={n} className="wg-card">
          <Bars n={3} />
        </div>
      ))}
    </div>
  ),
  legal: () => (
    <div className="wg-foot">
      <span>Privacy</span>
      <span>Terms</span>
      <span>Cookie policy</span>
    </div>
  ),
  'auth-ui': (s, brand, on) => (
    <div className="wg-middle">
      <div className="wg-card">
        <strong>Sign in</strong>
        <span className="wg-input">E-mail</span>
        <span className="wg-input">Password</span>
        <span className="wg-button" style={brand}>
          Sign in
        </span>
        <p>{on ? 'No account yet? Create one' : 'Only invited accounts can sign in.'}</p>
      </div>
    </div>
  ),
};

export function Preview({ widget, product }) {
  const draw = DRAW[widget.id];
  if (!draw) return null;
  const colour = /^#[0-9a-f]{6}$/i.test(product.brand_color || '') ? product.brand_color : null;
  const brand = colour ? { background: colour, borderColor: colour, color: inkOn(colour) } : undefined;
  // (a sign-in page is there either way; what the switch changes is the line under it)
  const seen = widget.enabled || widget.id === 'auth-ui';
  return (
    <div className={`wg-site ${seen ? '' : 'is-off'}`} role="img" aria-label={`${widget.name} on the site of ${product.name}`}>
      <div className="wg-top">{product.name}</div>
      <div className="wg-page">
        {!['auth-ui', 'blog', 'contact'].includes(widget.id) && <Bars n={5} />}
        {draw(settingsOf(widget), brand, widget.enabled)}
      </div>
    </div>
  );
}
