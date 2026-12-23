/**
 * Widgets › All widgets — every add-on of the product's site with its state, its one next step and its switch.
 *
 *   GET   /api/customer-apps/:appId/widgets        PATCH /api/customer-apps/:appId/widgets/:id { enabled }
 */
import { listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Meter, Page, Panel, Skeleton, Stats, Toggle, fmt } from '../../kit.jsx';
import { PAGES } from '../../nav.js';
import { Note, WithApp, pageForPath } from '../integrations/_app.jsx';
import { versionChip, widgetFigures } from '../integrations/_r2-integ-catalogue.js';
import '../integrations/r2-integ.css';
import { NextStep, useSwitch, useWidgets } from './_parts.jsx';
import { describe, iconOf, runsLine, staleLine, surfaceOf, viewOf } from './_words.js';

/** The figures over the list: on, live on the site, waiting for their set-up, not installed; the kit's version. */
function Figures({ body }) {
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
            {versionChip(widget) && <Badge status="version">{versionChip(widget)}</Badge>}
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
    <Page
      hint="The add-ons of your template, on or off per product. Off keeps your data. A change is checked and built before it goes live, a few minutes."
      actions={
        app.base && (
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => state.reload()}>
            <Icon name="refresh-cw" /> Refresh
          </button>
        )
      }
    >
      {asking}
      <WithApp app={app} none="Widgets appear once the product is set up.">
        <Load
          state={state}
          skeleton={
            <div className="ok-stack">
              <Skeleton tiles={4} />
              <Skeleton rows={6} cols={3} />
            </div>
          }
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
              <Figures body={body} />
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
