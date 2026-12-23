/**
 * _preview.jsx — the connect page as a customer's own user will see it, drawn from what is in the form right now.
 * The customer's colours, corners and logo are written on ONE element (`.wl-brand`) and read only inside it; the rest
 * of the app keeps its own look. Nothing here asks the server anything, and its buttons do nothing.
 */
import { useId, useState } from 'react';
import { Icon, Panel, Picture, Tabs } from '../../kit.jsx';
import { isColour, labelColour } from './_draft.js';
import { Mark, iconOf } from './_marks.jsx';

const TABS = [
  { id: 'welcome', label: 'Welcome' },
  { id: 'form', label: 'Form' },
  { id: 'choose', label: 'Choose' },
  { id: 'success', label: 'Connected' },
  { id: 'error', label: 'Not connected' },
];
/** What a sign-in could have found: samples, so there are rows to look at (said as such under the preview). */
const SAMPLES = ['Harbour Bakery', 'Harbour Bakery Lisbon', 'Harbour Catering'];

/** The look as the page's own variables. A value that is not usable yet falls back to the server's usual one. */
function lookOf(design, catalogue) {
  const usual = catalogue.defaults?.design || {};
  const colour = (key) => (isColour(design[key]) ? design[key].trim() : usual[key]);
  const [white, black] = [labelColour(catalogue, 'light'), labelColour(catalogue, 'dark')];
  const dark = design.background === 'dark';
  return {
    '--wl-button': colour('button'),
    '--wl-button-text': design.button_text === 'dark' ? black : white,
    '--wl-accent': colour('accent'),
    '--wl-surface': dark ? black : white,
    '--wl-ink': dark ? white : black,
    '--wl-radius': `${Number(design.radius) || 0}px`,
  };
}

function Pattern({ banner }) {
  const id = useId();
  if (banner === 'plain') return null;
  if (banner === 'dots' || banner === 'grid')
    return (
      <svg aria-hidden="true">
        <pattern id={id} width="20" height="20" patternUnits="userSpaceOnUse">
          {banner === 'dots' ? (
            <circle cx="3" cy="3" r="1.6" fill="currentColor" opacity="0.35" />
          ) : (
            <path d="M20 0H0V20" fill="none" stroke="currentColor" opacity="0.3" />
          )}
        </pattern>
        <rect width="100%" height="100%" fill={`url(#${id})`} />
      </svg>
    );
  return (
    <svg aria-hidden="true" viewBox="0 0 400 120" preserveAspectRatio="none">
      {banner === 'rays' ? (
        Array.from({ length: 15 }, (_, n) => (
          <path key={n} d={`M200 150 L${n * 50 - 150} 0`} stroke="currentColor" strokeWidth="1.5" opacity="0.28" />
        ))
      ) : (
        <>
          <path d="M0 78 C70 40 130 112 200 78 S330 44 400 78 V120 H0Z" fill="currentColor" opacity="0.16" />
          <path d="M0 92 C80 60 140 122 210 92 S340 62 400 96 V120 H0Z" fill="currentColor" opacity="0.22" />
          <path d="M0 106 C90 86 150 126 220 106 S350 88 400 110 V120 H0Z" fill="currentColor" opacity="0.3" />
        </>
      )}
    </svg>
  );
}

const Button = ({ children, quiet = false }) => (
  <span className={quiet ? 'wl-page-quiet' : 'wl-page-button'} aria-hidden="true">
    {children}
  </span>
);

function Welcome({ draft, network, say }) {
  return (
    <>
      <h3>{say('welcome_heading')}</h3>
      <ul>
        {[
          ['welcome_line_one', draft.design.icon_one],
          ['welcome_line_two', draft.design.icon_two],
        ].map(([key, icon]) => (
          <li key={key}>
            <Icon name={iconOf(icon) || 'lock'} size={18} /> <span>{say(key)}</span>
          </li>
        ))}
      </ul>
      <p className="wl-page-soft">
        {network.mode === 'form'
          ? `You will type your ${network.label} details on the next screen.`
          : `You will sign in on ${network.label}'s own page, then come back here.`}
      </p>
      <Button>Continue</Button>
      <Button quiet>Cancel</Button>
    </>
  );
}

function Details({ network, app }) {
  if (network.mode !== 'form')
    return (
      <>
        <h3>
          Connect your {network.label} to {app}
        </h3>
        <p className="wl-page-soft">You will sign in on {network.label}&apos;s own page, then come back here.</p>
        <Button>Continue to {network.label}</Button>
        <Button quiet>Cancel</Button>
      </>
    );
  const server = network.fields.find((f) => f.key === network.server_login);
  const rest = network.fields.filter((f) => f !== server);
  const field = (f) => (
    <div key={f.key} className="wl-page-field">
      <span>{f.label}</span>
      <span>{f.placeholder}</span>
    </div>
  );
  return (
    <>
      <h3>
        Connect your {network.label} to {app}
      </h3>
      <p className="wl-page-soft">
        Type the details {network.label} gave you. They are sent once, over a secure connection, and never shown again.
      </p>
      {server && (
        <>
          {field(server)}
          <Button>Continue with {network.label}</Button>
          <p className="wl-page-soft">or paste an access token from that server</p>
        </>
      )}
      {rest.map(field)}
      <Button>Connect</Button>
      <Button quiet>Cancel</Button>
    </>
  );
}

function Choose({ network, app }) {
  return (
    <>
      <h3>Choose the {network.label} account to connect</h3>
      <p className="wl-page-soft">Your sign-in gives access to more than one. Pick the one {app} should use.</p>
      {SAMPLES.map((name, n) => (
        <div key={name} className={`wl-page-choice ${n ? '' : 'is-on'}`}>
          <span className="wl-page-tick">{!n && <Icon name="check" size={11} />}</span> {name}
        </div>
      ))}
      <Button>Connect account</Button>
      <Button quiet>Cancel</Button>
    </>
  );
}

const Result = ({ ok, network, app, say }) => (
  <div className="wl-page-result">
    <Icon name={ok ? 'circle-check' : 'circle-x'} size={36} />
    <h3>{ok ? 'Connected' : 'Not connected'}</h3>
    <p>{say(ok ? 'success_message' : 'error_message')}</p>
    {!ok && <p className="wl-page-why">The sign-in at {network.label} was cancelled or not allowed.</p>}
    <Button>Back to {app}</Button>
  </div>
);

export function Preview({ draft, logo, networks, catalogue }) {
  const [tab, setTab] = useState('welcome');
  const [chosen, setChosen] = useState(networks[0]?.id);
  const network = networks.find((n) => n.id === chosen) || networks[0];
  if (!network) return null;
  const app = draft.app_title.trim() || catalogue.platform_name;
  const usual = Object.fromEntries((catalogue.texts || []).map((f) => [f.key, f.default]));
  const say = (key) => (draft.texts[key]?.trim() || usual[key] || '').replaceAll('{app}', app).replaceAll('{network}', network.label);
  const legal = [draft.terms_url.trim() && 'Terms', draft.privacy_url.trim() && 'Privacy'].filter(Boolean);
  const part = { draft, network, app, say };
  return (
    <div className="wl-preview">
      <Panel title="Live preview" hint="What your customer's person sees, with the changes you have not saved yet.">
        <div className="wl-stack">
          <Tabs items={TABS} value={tab} onChange={setTab} label="Screen to preview" />
          <select className="input select" aria-label="Network to preview" value={network.id} onChange={(e) => setChosen(e.target.value)}>
            {networks.map((n) => (
              <option key={n.id} value={n.id}>
                {n.label}
              </option>
            ))}
          </select>
          <div className="wl-brand" style={lookOf(draft.design, catalogue)} data-tab={tab}>
            <div className="wl-card">
              <div className="wl-banner">
                <Pattern banner={draft.design.banner} />
                <span className="wl-tile">
                  <Picture
                    src={logo}
                    alt=""
                    size={56}
                    fallback={<strong>{(draft.app_title.trim() || catalogue.platform_name).slice(0, 1).toUpperCase()}</strong>}
                  />
                </span>
                <span className="wl-link">
                  <Icon name="link-2" size={14} />
                </span>
                <span className="wl-tile">
                  <Mark network={network} size={28} />
                </span>
              </div>
              <div className="wl-page">
                {tab === 'welcome' && <Welcome {...part} />}
                {tab === 'form' && <Details {...part} />}
                {tab === 'choose' && <Choose {...part} />}
                {(tab === 'success' || tab === 'error') && <Result ok={tab === 'success'} {...part} />}
              </div>
            </div>
            <p className="wl-foot">
              {legal.length > 0 && (
                <span>
                  {legal.map((words) => (
                    <u key={words}>{words}</u>
                  ))}
                </span>
              )}
              <span>
                <Icon name="lock" size={12} /> Secured by {catalogue.platform_name}
              </span>
            </p>
          </div>
          {tab === 'form' && network.mode !== 'form' && (
            <p className="muted">
              {network.label} has its own sign-in page, so there is no form to fill in. This is what a person sees instead when the welcome
              screen is off. Pick a network such as Bluesky to see a form.
            </p>
          )}
          {tab === 'choose' && <p className="muted">The three names are examples. A real page lists what the sign-in found.</p>}
        </div>
      </Panel>
    </div>
  );
}
