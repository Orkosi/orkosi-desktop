/**
 * Widgets › All widgets — every add-on of the product's site with its state, its one next step and its switch.
 *
 *   GET   /api/customer-apps/:appId/widgets        PATCH /api/customer-apps/:appId/widgets/:id { enabled }
 */
import { listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Page, Panel, Toggle } from '../../kit.jsx';
import { PAGES } from '../../nav.js';
import { Note, WithApp, pageForPath } from '../integrations/_app.jsx';
import { NextStep, useSwitch, useWidgets } from './_parts.jsx';
import { describe, iconOf, runsLine, staleLine, surfaceOf, viewOf } from './_words.js';

function Row({ widget, busy, change, turn }) {
  const { go } = useOrkosi();
  const view = viewOf(widget);
  const own = PAGES.find((p) => p.id === `widget-${widget.id}`);
  const surface = pageForPath(surfaceOf(widget));
  return (
    <li className="wg-row" data-widget={widget.id}>
      <div className="wg-row-name">
        <Icon name={iconOf(widget.id)} />
        <div>
          <div className="row">
            <strong>{widget.name}</strong>
            <Badge tone={view.pill[1]}>{view.pill[0]}</Badge>
          </div>
          <p className="muted">{describe(widget)}</p>
          {view.reason && <p className={view.state === 'failed' ? 'is-bad' : 'muted'}>{view.reason}</p>}
          <p className="muted">{runsLine(widget.delivery)}</p>
        </div>
      </div>
      <div className="wg-row-side">
        <NextStep widget={widget} view={view} busy={busy} change={change} onSettings={own && (() => go(own.id))} />
        {surface && view.action !== 'set_up' && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => go(surface.id)}>
            Open {surface.label}
          </button>
        )}
        {own && (
          <button type="button" className="btn btn-sm" onClick={() => go(own.id)} aria-label={`Set up ${widget.name}`}>
            Settings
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

export default function Widgets() {
  const { app, state, change, busy } = useWidgets();
  const [turn, asking] = useSwitch(change);
  return (
    <Page hint="The add-ons of your template, on or off per product. Off keeps your data.">
      {asking}
      <WithApp app={app} none="Widgets appear once the product is set up.">
        <Load
          state={state}
          isEmpty={(body) => !listOf(body).length}
          empty={
            <Empty icon="blocks" title="No widgets for this product type yet">
              Its template has no add-ons to switch on or off.
            </Empty>
          }
        >
          {(body) => (
            <>
              {body.meta?.stale && <Note icon="clock">{staleLine(body.meta.stale)}</Note>}
              <Panel flush label="Widgets">
                <ul className="ok-rows">
                  {listOf(body).map((w) => (
                    <Row key={w.id} widget={w} busy={busy} change={change} turn={turn} />
                  ))}
                </ul>
              </Panel>
            </>
          )}
        </Load>
      </WithApp>
    </Page>
  );
}
