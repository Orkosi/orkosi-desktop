/**
 * marketing-whatsapp.jsx: WhatsApp. The numbers a business answers from, the templates it may start a conversation
 * with, forms people fill in inside WhatsApp (flows), groups, and what is told to Meta about sales.
 * Routes (`/marketing/whatsapp`): GET /senders and /signup/config here; each section names its own (`_wa-senders.jsx`,
 * `_wa-templates.jsx`, `_wa-flows.jsx`, `_wa-groups.jsx`, `_wa-conversions.jsx`).
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Empty, Load, Page, Tabs, useLoad } from '../../kit.jsx';
import { Btn, Pick } from './_parts.jsx';
import { Senders, WHATSAPP } from './_wa-senders.jsx';
import { Templates } from './_wa-templates.jsx';
import { Flows } from './_wa-flows.jsx';
import { Groups } from './_wa-groups.jsx';
import { Conversions } from './_wa-conversions.jsx';

const PART = { templates: Templates, flows: Flows, groups: Groups, conversions: Conversions };

export default function MarketingWhatsApp() {
  const { product, params, go } = useOrkosi();
  const [tab, setTab] = useState(params?.tab || 'overview');
  const [picked, setPicked] = useState('');
  const senders = useLoad(() => api.get(`${WHATSAPP}/senders`, { product_slug: product.slug, limit: 100 }), [product.slug], {
    every: 30000,
  });
  const gate = useLoad(() => api.get(`${WHATSAPP}/signup/config`), []);
  const rows = listOf(senders.data);
  const own = rows.filter((s) => !s.sandbox);
  const sender = own.find((s) => String(s.id) === picked) || own[0];
  const Part = PART[tab];
  return (
    <Page actions={<Btn onClick={() => go('marketing-inbox')}>Open the inbox</Btn>}>
      <Tabs
        label="WhatsApp"
        value={tab}
        onChange={setTab}
        items={[
          { id: 'overview', label: 'Overview' },
          { id: 'templates', label: 'Templates' },
          { id: 'flows', label: 'Flows' },
          { id: 'groups', label: 'Groups' },
          { id: 'conversions', label: 'Conversions' },
        ]}
      />
      <Load state={senders}>
        {() =>
          !Part ? (
            <Senders rows={rows} gate={itemOf(gate.data) || {}} onDone={() => senders.reload(true)} />
          ) : sender ? (
            <>
              {own.length > 1 && (
                <div className="cm-filters">
                  <Pick
                    label="Number"
                    value={String(sender.id)}
                    onChange={setPicked}
                    options={own.map((s) => ({ id: String(s.id), label: `${s.name || s.number} (${s.number})` }))}
                  />
                </div>
              )}
              <Part key={sender.id} sender={sender} />
            </>
          ) : (
            <Empty
              icon="message-circle"
              title="Connect a WhatsApp number first"
              action={
                <Btn primary onClick={() => setTab('overview')}>
                  Go to the numbers
                </Btn>
              }
            >
              {
                {
                  templates: 'Templates belong to a WhatsApp Business number of your own.',
                  flows: 'A flow is sent from a WhatsApp Business number of your own.',
                  groups: 'A group is made from a WhatsApp Business number of your own.',
                  conversions: 'Conversions are counted from the conversations of a number of your own.',
                }[tab]
              }
            </Empty>
          )
        }
      </Load>
    </Page>
  );
}
