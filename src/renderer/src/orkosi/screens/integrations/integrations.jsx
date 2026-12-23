/**
 * Integrations › Built-in — what every product has from day one (e-mail, payments, ads, analytics, chat, blog) and
 * what each still needs, then the outside platforms Orkosi has plugged in, with what a use costs.
 *
 *   GET /api/customer-apps/:appId/integrations   { data: [service], meta: { total, on }, built_in: { platforms, fee_pct } }
 */
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Page, Panel, Rows, useLoad } from '../../kit.jsx';
import { WithApp, pageForPath, useApp } from './_app.jsx';
import './integrations.css';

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

function Services({ rows }) {
  const { go } = useOrkosi();
  return (
    <Panel flush title="Services" hint="Everything this product runs with. On means it is working now; the others say what they need.">
      <Rows
        items={rows.map((s) => ({
          id: s.id,
          icon: iconOf(s.icon),
          title: s.label,
          sub: s.on ? s.summary : s.setup || s.summary,
          right: s.on ? <Badge tone="ok">On</Badge> : <Badge tone="warn">Needs setup</Badge>,
          path: s.path,
        }))}
        onOpen={(row) => {
          const page = pageForPath(row.path);
          if (page) go(page.id);
        }}
      />
    </Panel>
  );
}

function Platforms({ builtIn }) {
  const { go, product } = useOrkosi();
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
        smallest > 0 && `The smallest charge is $${smallest.toFixed(2)}.`,
      ]
        .filter(Boolean)
        .join(' ')}
      actions={
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => go('assistant', { ask: `What can I do for ${product.name} with the built-in platforms?` })}
        >
          <Icon name="message-square" /> Ask the assistant
        </button>
      }
    >
      <Rows
        items={builtIn.platforms.map((p) => ({
          id: p.id,
          icon: iconOf(p.icon),
          title: p.name,
          sub: (p.does || []).map((d) => d.label).join(' · '),
        }))}
      />
    </Panel>
  );
}

export default function BuiltIn() {
  const app = useApp();
  const state = useLoad(() => api.get(`${app.base}/integrations`), [app.base], { skip: !app.base });
  return (
    <Page>
      <WithApp app={app} none="Its services appear once the product is set up.">
        <Load state={state} isEmpty={(b) => !listOf(b).length} empty={<Empty icon="plug" title="No service to show yet" />}>
          {(body) => (
            <>
              <Services rows={listOf(body)} />
              {body.built_in?.platforms?.length > 0 && <Platforms builtIn={body.built_in} />}
            </>
          )}
        </Load>
      </WithApp>
    </Page>
  );
}
