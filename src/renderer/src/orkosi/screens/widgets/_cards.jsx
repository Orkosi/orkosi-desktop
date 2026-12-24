/**
 * _cards.jsx — the Widgets page's list: the figures over it and one card per widget, with its name, what it does, its
 * state for this product, its one next step and its switch. A card opens that widget's own page inside the Widgets
 * screen (`onOpen`); the page itself is _parts.jsx.
 */
import { listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Icon, Meter, Stats, Toggle, fmt } from '../../kit.jsx';
import { pageForPath } from '../integrations/_app.jsx';
import { versionChip, widgetFigures } from '../integrations/_r2-integ-catalogue.js';
import { NextStep } from './_parts.jsx';
import { describe, iconOf, runsLine, surfaceOf, viewOf } from './_words.js';

/** The figures over the cards: on, live on the site, waiting for their set-up, not installed; the kit's version. */
export function Figures({ body }) {
  const f = widgetFigures(body);
  return (
    <div className="ok-stack r2i-figures">
      <Stats
        items={[
          {
            label: 'On',
            value: `${f.on} of ${f.installed}`,
            hint: f.kit ? `installed, kit v${f.kit}` : 'installed',
            tone: f.on ? 'ok' : undefined,
          },
          { label: 'Live on your site', value: fmt.num(f.live), hint: f.live ? 'seen by a visitor' : 'none seen by a visitor yet' },
          {
            label: 'To set up',
            value: fmt.num(f.setUp),
            hint: f.setUp ? 'on, nothing on the site yet' : 'nothing waiting',
            tone: f.setUp ? 'warn' : undefined,
          },
          { label: 'Not installed', value: fmt.num(f.notInstalled), hint: f.notInstalled ? 'in the catalogue' : 'every widget is in' },
        ]}
      />
      <Meter value={f.on} of={f.installed} tone="ok" />
    </div>
  );
}

function Card({ widget, busy, change, turn, onOpen }) {
  const { go } = useOrkosi();
  const view = viewOf(widget);
  const surface = pageForPath(surfaceOf(widget));
  const runs = runsLine(widget.delivery);
  return (
    <li className="wg-item" data-widget={widget.id}>
      <button type="button" className="wg-item-open" aria-label={`Open ${widget.name}`} onClick={() => onOpen(widget.id)}>
        <span className="wg-item-head">
          <Icon name={iconOf(widget.id)} />
          <strong>{widget.name}</strong>
          <Icon name="chevron-right" size={12} />
        </span>
        <span className="row">
          <Badge tone={view.pill[1]}>{view.pill[0]}</Badge>
          {versionChip(widget) && <Badge status="version">{versionChip(widget)}</Badge>}
        </span>
        <span className="muted wg-item-line">{describe(widget)}</span>
        {view.reason && <span className={view.state === 'failed' ? 'is-bad wg-item-line' : 'muted wg-item-line'}>{view.reason}</span>}
        {runs && <span className="muted wg-small wg-item-line">{runs}</span>}
      </button>
      <div className="wg-item-side">
        <NextStep widget={widget} view={view} busy={busy} change={change} onSettings={() => onOpen(widget.id)} />
        {surface && view.action !== 'set_up' && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => go(surface.id)}>
            Open {surface.label}
          </button>
        )}
        <Toggle
          checked={widget.enabled}
          disabled={busy || !view.canSwitch}
          label={<span className="in-hidden">{widget.name}</span>}
          onChange={(on) => turn(widget, on)}
        />
      </div>
    </li>
  );
}

/** Every widget of the product as a card, in the server's order. */
export function Cards({ body, busy, change, turn, onOpen }) {
  return (
    <ul className="wg-items" aria-label="Widgets">
      {listOf(body).map((w) => (
        <Card key={w.id} widget={w} busy={busy} change={change} turn={turn} onOpen={onOpen} />
      ))}
    </ul>
  );
}
