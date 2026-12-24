/**
 * Integrations › Built-in — what every product has from day one (e-mail, payments, ads, analytics, chat, blog) as a
 * catalogue: how many are on, each with its mark and its state, then the outside platforms Orkosi has plugged in,
 * with what a use costs.
 *
 *   GET /api/customer-apps/:appId/integrations   { data: [service], meta: { total, on }, built_in: { platforms, fee_pct } }
 */
import { startChat } from '../../../bus.js';
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { NetworkMark } from '../../NetworkMark.jsx';
import { Badge, Empty, Icon, Load, Meter, Out, Page, Panel, Skeleton, Stats, fmt, useLoad } from '../../kit.jsx';
import { WithApp, pageForPath, useApp } from './_app.jsx';
import { builtInFigures, serviceMark } from './_r2-integ-catalogue.js';
import './integrations.css';
import './r2-integ.css';

/** The icon names the server uses (the website's component names) as the app's own. */
const ICONS = {
  Mail: 'mail',
  CreditCard: 'credit-card',
  Megaphone: 'megaphone',
  BarChart3: 'chart-column',
  MessageSquare: 'message-square',
  Newspaper: 'newspaper',
  AudioLines: 'audio-lines',
  Clapperboard: 'clapperboard',
  Database: 'database',
  Globe: 'globe',
  Image: 'image',
  Mic: 'mic',
  Music: 'music',
  Search: 'search',
};
const iconOf = (name) => ICONS[name] || 'plug';

/** The mark of a service: the real one where the service is another company's (Stripe), else its own icon on a tile. */
function Mark({ service }) {
  const id = serviceMark(service);
  if (id) return <NetworkMark id={id} tile size={18} label={service.label} />;
  return (
    <span className="ok-mark-tile r2i-tile" aria-hidden="true">
      <Icon name={iconOf(service.icon)} size={16} />
    </span>
  );
}

function Services({ rows, meta }) {
  const { go } = useOrkosi();
  const f = builtInFigures(rows, meta);
  return (
    <Panel
      flush
      title="Services"
      hint="Everything this product runs with. On means it is working now; the others say what they need."
      actions={
        <Badge tone={f.on === f.total ? 'ok' : 'warn'} status="services-on">
          {f.on} of {f.total} on
        </Badge>
      }
    >
      <ul className="r2i-catalogue" aria-label="Services">
        {rows.map((s) => {
          const page = pageForPath(s.path);
          return (
            <li
              key={s.id}
              className={page ? 'is-press' : ''}
              data-service={s.id}
              role={page ? 'button' : undefined}
              tabIndex={page ? 0 : undefined}
              aria-label={page ? `Open ${s.label}` : undefined}
              onClick={page ? () => go(page.id) : undefined}
              onKeyDown={page ? (e) => e.key === 'Enter' && go(page.id) : undefined}
            >
              <Mark service={s} />
              <div className="r2i-catalogue-words">
                <div className="row">
                  <strong>{s.label}</strong>
                  {s.on ? <Badge tone="ok">On</Badge> : <Badge tone="warn">Needs setup</Badge>}
                </div>
                <p className="muted">{s.on ? s.summary : s.setup || s.summary}</p>
              </div>
              {page && <Icon name="chevron-right" size={14} />}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function Platforms({ builtIn }) {
  const { origin } = useOrkosi();
  const fee = Number(builtIn.fee_pct);
  const smallest = Number(builtIn.smallest_charge_usd);
  return (
    <Panel
      flush
      title="Built-in platforms"
      hint={[
        'These platforms are already plugged in: nothing to connect and no key to paste.',
        fee > 0 &&
          `Each use is paid from your credits at what the platform charges plus ${fee}%; a task that uses one counts it in the task's own price.`,
        smallest > 0 && `The smallest charge is ${fmt.money(Math.round(smallest * 100), 'USD')}.`,
      ]
        .filter(Boolean)
        .join(' ')}
      actions={
        <div className="row">
          <Out href={`${origin}/pricing`}>See the price list</Out>
          {/* (the website's assistant is not a page of the app: the chat here is the left bar's, with the coding tool) */}
          <button
            type="button"
            className="btn btn-sm"
            title="Starts a chat with your coding tool in a folder of this computer, as New chat in the left bar does"
            onClick={startChat}
          >
            <Icon name="message-square" /> Chat with your coding tool
          </button>
        </div>
      }
    >
      <ul className="r2i-catalogue" aria-label="Built-in platforms">
        {builtIn.platforms.map((p) => (
          <li key={p.id} data-platform={p.id}>
            <NetworkMark id={p.id} tile size={18} label={p.name} />
            <div className="r2i-catalogue-words">
              <strong>{p.name}</strong>
              <p className="muted">{(p.does || []).map((d) => d.label).join(' · ')}</p>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** The figures over the page: the services on, the platforms plugged in, and the fee a use carries. */
function Figures({ rows, meta, builtIn }) {
  const f = builtInFigures(rows, meta, builtIn);
  return (
    <div className="ok-stack r2i-figures">
      <Stats
        items={[
          {
            label: 'Services on',
            value: `${f.on} of ${f.total}`,
            hint: f.needs ? `${f.needs} need${f.needs === 1 ? 's' : ''} setup` : 'all working',
            tone: f.needs ? 'warn' : 'ok',
          },
          { label: 'Built-in platforms', value: fmt.num(f.platforms), hint: f.platforms ? `${f.does} things they do` : 'none plugged in' },
          {
            label: 'Fee on a use',
            value: f.fee === null ? 'Not set' : f.fee ? `${f.fee}%` : 'None',
            hint: f.fee === null ? 'the server did not say' : 'over the platform’s price',
          },
        ]}
      />
      <Meter value={f.on} of={f.total} tone="ok" />
    </div>
  );
}

export default function BuiltIn() {
  const app = useApp();
  const state = useLoad(() => api.get(`${app.base}/integrations`), [app.base], { skip: !app.base });
  return (
    <Page>
      <WithApp app={app} none="Its services appear once the product is set up.">
        <Load
          state={state}
          skeleton={
            <div className="ok-stack">
              <Skeleton tiles={3} />
              <Skeleton rows={6} cols={3} />
            </div>
          }
          isEmpty={(b) => !listOf(b).length}
          empty={<Empty icon="plug" title="No service to show yet" />}
        >
          {(body) => (
            <>
              <Figures rows={listOf(body)} meta={body.meta} builtIn={body.built_in} />
              <Services rows={listOf(body)} meta={body.meta} />
              {body.built_in?.platforms?.length > 0 && <Platforms builtIn={body.built_in} />}
            </>
          )}
        </Load>
      </WithApp>
    </Page>
  );
}
