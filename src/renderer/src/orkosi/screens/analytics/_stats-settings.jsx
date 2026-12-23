/**
 * _stats-settings.jsx — what the site measures beyond page views, and whose visits are never recorded: countries,
 * pages, and single addresses (kept only as a fingerprint, so a label and a date are all that can be shown).
 *
 *   PATCH  /api/customer-apps/:appId/insights/stats/settings/tracking { <switch>: true | false }
 *   PUT    /api/customer-apps/:appId/insights/stats/settings/shields { countries | pages }
 *   POST   /api/customer-apps/:appId/insights/stats/settings/shields/visitors { address | current, label }
 *   DELETE /api/customer-apps/:appId/insights/stats/settings/shields/visitors/:hash
 */
import { useState } from 'react';
import { api } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Icon, Panel, Toggle, fmt } from '../../kit.jsx';
import { countryName } from './_words.js';

const SWITCHES = [
  ['outbound', 'Outbound link clicks', 'A click on a link to another site is recorded as outbound_click with the address it went to.'],
  ['downloads', 'File downloads', 'A click on a link to a file (pdf, zip, csv, docx and 20 more types) is recorded as file_download.'],
  ['forms', 'Form submissions', "A submitted form is recorded as form_submit with the form's name and page. What was typed is never read."],
  ['not_found', '404 pages', 'A page that answers "not found" is recorded as not_found, so broken links show up with their address.'],
  ['engagement', 'Engagement', 'Time on page (only while the tab is visible) and how far down the page was scrolled.'],
  ['hash', 'Hash-based routing', 'For a site that keeps its page after the # sign: each #/route counts as a page.'],
];

export function Measured({ path, settings, save, busy }) {
  return (
    <Panel title="What is measured" hint="Beyond page views, with nothing to add to your site">
      <div className="an-stack">
        {SWITCHES.map(([key, label, hint]) => (
          <Toggle
            key={key}
            label={label}
            hint={hint}
            checked={settings.tracking?.[key] === true}
            disabled={busy || !settings.can_manage}
            onChange={(on) => save(() => api.patch(`${path}/tracking`, { [key]: on }))}
          />
        ))}
        <p className="muted">
          Add <code>data-orkosi-ignore</code> to a link or a form to leave that one out. Custom events:{' '}
          <code>{"orkosi.track('signup', { props: { plan: 'pro' } })"}</code>.
        </p>
        {!settings.can_manage && <p className="muted">Only an admin of this product changes these.</p>}
      </div>
    </Panel>
  );
}

/** What is left out, each with its cross. */
function Chips({ items, onRemove, disabled, empty }) {
  if (!items.length) return <p className="muted">{empty}</p>;
  return (
    <div className="an-bar">
      {items.map((item) => (
        <span key={item.id} className="an-chip">
          <span>{item.words}</span>
          <button type="button" aria-label={`Remove ${item.words}`} disabled={disabled} onClick={() => onRemove(item.id)}>
            <Icon name="x" size={11} />
          </button>
        </span>
      ))}
    </div>
  );
}

/** One line to type and add. What was typed stays when the server refuses it. */
function AddLine({ label, placeholder, maxLength, disabled, onAdd, children }) {
  const [value, setValue] = useState('');
  const add = async (event) => {
    event.preventDefault();
    if (await onAdd(value.trim())) setValue('');
  };
  return (
    <form className="an-bar" onSubmit={add}>
      {children}
      <input
        className="input"
        aria-label={label}
        placeholder={placeholder}
        maxLength={maxLength}
        value={value}
        disabled={disabled}
        onChange={(e) => setValue(e.target.value)}
      />
      <button type="submit" className="btn btn-sm" disabled={disabled || !value.trim()}>
        <Icon name="plus" /> Add
      </button>
    </form>
  );
}

export function Shields({ path, settings, save, busy }) {
  const { toast } = useOrkosi();
  const [label, setLabel] = useState('');
  const { countries = [], pages = [], visitors = [] } = settings.shields || {};
  const locked = busy || !settings.can_manage;
  const put = (part) => save(() => api.put(`${path}/shields`, part));
  const leaveOut = async (who) => {
    const out = await save(() => api.post(`${path}/shields/visitors`, who), 'That address is left out from now on.');
    if (out) setLabel('');
    return out;
  };
  const addCountry = (typed) => {
    const code = typed.toUpperCase();
    if (/^[A-Z]{2}$/.test(code)) return put({ countries: [...new Set([...countries, code])] });
    toast('A country is its two-letter code, like PT or US.');
    return null;
  };
  return (
    <Panel title="Who is left out" hint="Visits that match are never recorded">
      <div className="an-stack">
        <section className="an-sub" aria-label="Excluded countries">
          <h3>Countries</h3>
          <Chips
            items={countries.map((c) => ({ id: c, words: `${countryName(c) || c} (${c})` }))}
            disabled={locked}
            empty="No country is excluded."
            onRemove={(c) => put({ countries: countries.filter((x) => x !== c) })}
          />
          <AddLine label="Country code" placeholder="PT" maxLength={2} disabled={locked} onAdd={addCountry} />
        </section>
        <section className="an-sub" aria-label="Excluded pages">
          <h3>Pages</h3>
          <Chips
            items={pages.map((p) => ({ id: p, words: p }))}
            disabled={locked}
            empty="No page is excluded."
            onRemove={(p) => put({ pages: pages.filter((x) => x !== p) })}
          />
          <AddLine
            label="Page path"
            placeholder="/admin/**"
            maxLength={300}
            disabled={locked}
            onAdd={(p) => put({ pages: [...new Set([...pages, p])] })}
          />
          <p className="muted">Starts with /. * matches one part of the path, ** any depth.</p>
        </section>
        <section className="an-sub" aria-label="Excluded visitors">
          <h3>Visitors by address</h3>
          <Chips
            items={visitors.map((v) => ({ id: v.hash, words: v.label || `Added ${fmt.date(v.added_at)}` }))}
            disabled={locked}
            empty="No address is excluded."
            onRemove={(hash) => save(() => api.del(`${path}/shields/visitors/${hash}`))}
          />
          <AddLine
            label="IP address"
            placeholder="203.0.113.7"
            maxLength={64}
            disabled={locked}
            onAdd={(address) => leaveOut({ address, label: label.trim() })}
          >
            <input
              className="input"
              aria-label="Label for the next address"
              placeholder="Label, like Office"
              maxLength={80}
              value={label}
              disabled={locked}
              onChange={(e) => setLabel(e.target.value)}
            />
          </AddLine>
          <div>
            <button
              type="button"
              className="btn btn-sm"
              disabled={locked}
              onClick={() => leaveOut({ current: true, label: label.trim() || 'Me' })}
            >
              Exclude the address I am on
            </button>
          </div>
          <p className="muted">
            The address itself is not kept: only a fingerprint of it, which cannot be turned back into the address. To leave out one
            browser, open your site in it once with <code>?orkosi_ignore=1</code> (and <code>?orkosi_ignore=0</code> to count it again).
          </p>
        </section>
      </div>
    </Panel>
  );
}
