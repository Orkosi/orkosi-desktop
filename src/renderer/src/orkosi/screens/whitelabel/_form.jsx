/**
 * _form.jsx — the settings of the connect page, in the website's five groups. It edits the working copy and nothing
 * else (only the logo, which is a file, is sent as it is chosen). What may be chosen, the limits and the usual
 * sentences come from the server, so the form and the server's checks cannot drift apart.
 */
import { Field, Icon, Panel, Toggle } from '../../kit.jsx';
import { contrastOf, isColour } from './_draft.js';
import { Logo } from './_logo.jsx';
import { iconOf } from './_marks.jsx';

const SCREENS = { welcome: 'Welcome screen', success: 'Connected', error: 'Not connected' };

/** A line of text with how much of its limit is used once that is close. */
function Words({ label, hint, error, value, max, placeholder, onChange }) {
  const used = value.trim().length;
  const near = max && used > max * 0.8;
  return (
    <Field label={label} error={error} hint={near ? `${used} of ${max} characters` : hint}>
      <input
        className="input"
        value={value}
        placeholder={placeholder}
        aria-invalid={error ? true : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}

/** One of a few, each a button: `[{ id, label, icon? }]`. */
export function Pick({ label, hint, value, options, onChange }) {
  return (
    <div className="ok-field" role="group" aria-label={label}>
      <span className="ok-field-label">{label}</span>
      <div className="wl-picks">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            className={`wl-pick ${value === o.id ? 'is-on' : ''}`}
            aria-pressed={value === o.id}
            aria-label={o.icon ? o.label : undefined}
            title={o.icon ? o.label : undefined}
            onClick={() => onChange(o.id)}
          >
            {o.icon ? <Icon name={o.icon} size={16} /> : o.label}
          </button>
        ))}
      </div>
      {hint && <span className="muted">{hint}</span>}
    </div>
  );
}

function Colour({ label, hint, error, value, onChange }) {
  return (
    <Field label={label} hint={hint} error={error}>
      <span className="wl-colour">
        {/* (the system's own colour window; it cannot show a colour that is still being typed) */}
        <input
          type="color"
          aria-label={`Choose the ${label.toLowerCase()}`}
          value={isColour(value) ? value : undefined}
          onChange={(e) => onChange(e.target.value)}
        />
        <input
          className="input mono"
          aria-label={label}
          value={value}
          maxLength={7}
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          onChange={(e) => onChange(e.target.value.trim())}
        />
      </span>
    </Field>
  );
}

function ReturnSites({ sites, errors, max, onChange }) {
  return (
    <div className="wl-stack">
      {!sites.length && <p className="muted">No site yet. Until you add one, a link shows its result and the person closes the page.</p>}
      {sites.map((site, n) => (
        // (a row is edited in place, added at the end or removed: its place is what it is)
        <div key={n}>
          <div className="row">
            <input
              className="input"
              aria-label={`Site ${n + 1}`}
              placeholder="https://app.example.com"
              value={site}
              onChange={(e) => onChange(sites.map((s, at) => (at === n ? e.target.value : s)))}
            />
            <button
              type="button"
              className="icon-btn"
              aria-label={`Remove site ${n + 1}`}
              onClick={() => onChange(sites.filter((_s, at) => at !== n))}
            >
              <Icon name="trash-2" size={13} />
            </button>
          </div>
          {errors[`redirect_origins.${n}`] && <span className="ok-field-error">{errors[`redirect_origins.${n}`]}</span>}
        </div>
      ))}
      <div>
        <button type="button" className="btn btn-sm" disabled={max > 0 && sites.length >= max} onClick={() => onChange([...sites, ''])}>
          <Icon name="plus" /> Add a site
        </button>
      </div>
    </div>
  );
}

export function Form({ draft, errors, catalogue, settings, rules, confirm, onChange, onSettings }) {
  const { limits = {}, platform_name: platform, texts = [], icons = [] } = catalogue;
  const { design } = draft;
  const paint = (part) => onChange({ design: { ...design, ...part } });
  const contrast = contrastOf(design, catalogue);
  const marks = icons.map((i) => ({ ...i, icon: iconOf(i.id) }));
  return (
    <>
      <Panel title="Welcome screen">
        <Toggle
          checked={draft.welcome_always}
          onChange={(welcome_always) => onChange({ welcome_always })}
          label="Show on every connect link"
          hint="The welcome screen says who is asking before the person goes on. Switched on, every link your API creates shows it without asking for it each time. A test link made on this page always shows it."
        />
      </Panel>
      <Panel title="Branding">
        <div className="ok-form">
          <Words
            label="App title"
            hint={`Your product's name. It replaces ${platform} in the heading.`}
            error={errors.app_title}
            value={draft.app_title}
            max={limits.app_title}
            onChange={(app_title) => onChange({ app_title })}
          />
          <Logo settings={settings} rules={rules} platform={platform} confirm={confirm} onSettings={onSettings} />
          <Words
            label="Terms link"
            hint="Shown as a small link at the bottom of every screen."
            placeholder="https://example.com/terms"
            error={errors.terms_url}
            value={draft.terms_url}
            onChange={(terms_url) => onChange({ terms_url })}
          />
          <Words
            label="Privacy link"
            hint="Shown as a small link at the bottom of every screen."
            placeholder="https://example.com/privacy"
            error={errors.privacy_url}
            value={draft.privacy_url}
            onChange={(privacy_url) => onChange({ privacy_url })}
          />
          <p className="muted wl-line">
            <Icon name="lock" size={13} /> The line &quot;Secured by {platform}&quot; stays on the page and cannot be switched off. Right
            after this page, the network&apos;s own sign-in page names the {platform} app that asks for access, so the person is told here
            first.
          </p>
        </div>
      </Panel>
      <Panel title="Brand">
        <div className="ok-form">
          <Colour
            label="Accent colour"
            hint="Tints the banner behind the logos and colours the icons."
            error={errors['design.accent']}
            value={design.accent}
            onChange={(accent) => paint({ accent })}
          />
          <Pick
            label="Banner"
            hint="The pattern behind the two logos."
            value={design.banner}
            options={catalogue.banners || []}
            onChange={(banner) => paint({ banner })}
          />
          <Pick label="First line icon" value={design.icon_one} options={marks} onChange={(icon_one) => paint({ icon_one })} />
          <Pick label="Second line icon" value={design.icon_two} options={marks} onChange={(icon_two) => paint({ icon_two })} />
          <Colour
            label="Button colour"
            hint={`The colour of the main button.${contrast ? ` Contrast with its text: ${contrast.toFixed(1)} to 1 (it needs ${limits.min_button_contrast} to 1).` : ''}`}
            error={errors['design.button']}
            value={design.button}
            onChange={(button) => paint({ button })}
          />
          <Pick
            label="Button text"
            value={design.button_text}
            options={(catalogue.button_texts || []).map(({ id, label }) => ({ id, label }))}
            onChange={(button_text) => paint({ button_text })}
          />
          <Field label="Corner radius" hint="How round the card, the button and the fields are.">
            <span className="row">
              <input
                type="range"
                className="wl-range"
                min={limits.radius_min}
                max={limits.radius_max}
                value={Number(design.radius) || 0}
                aria-valuetext={`${design.radius} pixels`}
                onChange={(e) => paint({ radius: Number(e.target.value) })}
              />
              <span className="mono">{design.radius} px</span>
            </span>
          </Field>
          <Pick
            label="Page background"
            value={design.background}
            options={catalogue.backgrounds || []}
            onChange={(background) => paint({ background })}
          />
        </div>
      </Panel>
      <Panel
        title="Texts"
        hint="Write {app} where your app title goes and {network} where the network's name goes. An empty field uses the usual wording."
      >
        <div className="ok-form">
          {[...new Set(texts.map((f) => f.screen))].map((screen) => (
            <fieldset key={screen} className="wl-texts">
              <legend>{SCREENS[screen] || screen}</legend>
              {texts
                .filter((f) => f.screen === screen)
                .map((f) => (
                  <Words
                    key={f.key}
                    label={f.label}
                    placeholder={f.default}
                    error={errors[`texts.${f.key}`]}
                    value={draft.texts[f.key]}
                    max={f.max}
                    onChange={(words) => onChange({ texts: { ...draft.texts, [f.key]: words } })}
                  />
                ))}
            </fieldset>
          ))}
        </div>
      </Panel>
      <Panel
        title="Return sites"
        hint="After connecting, a link may send the person back to your site with the result. It may only go to a site listed here: a link that names any other address is refused when it is made, and checked again when the person goes back."
      >
        <ReturnSites
          sites={draft.redirect_origins}
          errors={errors}
          max={limits.redirect_origins}
          onChange={(redirect_origins) => onChange({ redirect_origins })}
        />
      </Panel>
    </>
  );
}
