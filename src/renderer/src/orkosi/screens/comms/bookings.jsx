/**
 * bookings.jsx: Bookings. The agenda of the business, its services, team and clients, the till, and the page where
 * people book by themselves.
 * Routes (`/customer-apps/:app/bookings`): GET the overview, GET /page/defaults, PUT /page here; each tab names its own
 * (`_book-*.jsx`).
 */
import { useState } from 'react';
import { call } from '../../../desktop.js';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Icon, Load, Page, Panel, Tabs, fmt, useLoad } from '../../kit.jsx';
import { Btn, FormModal, withApp } from './_parts.jsx';
import { basesOf } from './_book-lib.js';
import { Agenda } from './_book-agenda.jsx';
import { Services } from './_book-services.jsx';
import { Team } from './_book-team.jsx';
import { Clients } from './_book-clients.jsx';
import { Sales } from './_book-sales.jsx';
import { Settings } from './_book-settings.jsx';
import { Stats } from './_book-stats.jsx';

const TAB = { agenda: Agenda, services: Services, team: Team, clients: Clients, sales: Sales, settings: Settings, stats: Stats };

function SetUp({ base, onDone }) {
  const defaults = useLoad(() => api.get(`${base}/page/defaults`), [base]);
  const { product } = useOrkosi();
  const [form, setForm] = useState(false);
  return (
    <Panel title="Set up your bookings" hint="A page where clients pick a service, a person and a time, and an agenda for the team.">
      <Btn primary onClick={() => setForm(true)} disabled={!defaults.data && !defaults.error}>
        Create the booking page
      </Btn>
      {form && (
        <FormModal
          title="Create the booking page"
          hint="You can change all of it later. The page opens to clients once it has hours, a service and a person."
          yes="Create it"
          start={{ title: product.name, locale: 'en', currency: 'EUR', ...(itemOf(defaults.data)?.values || {}) }}
          fields={[
            { key: 'title', label: 'Name of the business', required: true, max: 120 },
            { key: 'slug', label: 'Address of the page', max: 60, hint: 'The last words of the link, small letters and dashes.' },
            { key: 'description', label: 'About', type: 'area', rows: 3, max: 1000 },
            { key: 'phone', label: 'Phone', max: 40 },
            { key: 'address', label: 'Address', max: 300 },
            { key: 'timezone', label: 'Time zone', required: true },
            { key: 'currency', label: 'Currency', required: true, max: 3 },
            {
              key: 'locale',
              label: 'Language of the page',
              type: 'select',
              options: [
                { id: 'en', label: 'English' },
                { id: 'pt', label: 'Portuguese' },
                { id: 'es', label: 'Spanish' },
              ],
            },
          ]}
          onClose={() => setForm(false)}
          onSave={async (v) => {
            await api.put(`${base}/page`, Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null)));
            onDone();
          }}
        />
      )}
    </Panel>
  );
}

function Missing({ setup, onTab }) {
  const steps = [
    ['hours', 'Set the opening hours', 'settings'],
    ['services', 'Add a service', 'services'],
    ['staff', 'Add a person to the team', 'team'],
  ].filter(([key]) => setup[key] === false);
  if (!steps.length) return null;
  return (
    <div className="cm-note is-warn">
      <p>Clients cannot book yet. What is missing:</p>
      <div className="cm-actions">
        {steps.map(([key, words, tab]) => (
          <Btn key={key} onClick={() => onTab(tab)}>
            {words}
          </Btn>
        ))}
      </div>
    </div>
  );
}

function Bookings({ app }) {
  const { params } = useOrkosi();
  const base = basesOf(app);
  const [tab, setTab] = useState(params?.tab || 'agenda');
  const overview = useLoad(() => api.get(base), [base], { every: 60000 });
  const o = itemOf(overview.data);
  const c = o?.counts || {};
  const Tab = TAB[tab];
  const reload = () => overview.reload(true);
  return (
    <Page
      hint={
        o?.page
          ? `${fmt.num(c.today || 0)} ${c.today === 1 ? 'appointment' : 'appointments'} today, ${fmt.num(c.upcoming || 0)} upcoming.`
          : undefined
      }
      actions={
        o?.public_url && (
          <Btn onClick={() => call('open:external', o.public_url).catch(() => {})}>
            Booking page <Icon name="external-link" size={12} />
          </Btn>
        )
      }
    >
      <Load state={overview}>
        {() =>
          !o.page ? (
            <SetUp base={base} onDone={reload} />
          ) : (
            <>
              <Tabs
                label="Bookings"
                value={tab}
                onChange={setTab}
                items={[
                  { id: 'agenda', label: 'Agenda' },
                  { id: 'services', label: 'Services' },
                  { id: 'team', label: 'Team' },
                  { id: 'clients', label: 'Clients' },
                  { id: 'sales', label: 'Sales' },
                  { id: 'settings', label: 'Settings' },
                  { id: 'stats', label: 'Statistics' },
                ]}
              />
              {o.setup && <Missing setup={o.setup} onTab={setTab} />}
              <Tab
                base={base}
                page={o.page}
                publicUrl={o.public_url}
                zone={o.page.timezone}
                currency={o.page.currency || 'EUR'}
                onDone={reload}
              />
            </>
          )
        }
      </Load>
    </Page>
  );
}

export default withApp(Bookings);
