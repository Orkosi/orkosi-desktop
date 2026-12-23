/**
 * marketing-phone.jsx: Phone. Numbers of the business and what a call or a text to them does, the calls, the texts, and
 * what the carriers ask for: names, registrations, papers.
 * Routes (`/marketing/telephony`): GET /status and /overview here; each section names its own (`_phone-*.jsx`). Texts are
 * the conversations of the inbox (`_threads.jsx`) kept to text messages.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Empty, Load, Page, Tabs, useLoad } from '../../kit.jsx';
import { Btn } from './_parts.jsx';
import { Conversations, INBOX } from './_threads.jsx';
import { Numbers, PHONE } from './_phone-numbers.jsx';
import { Calls } from './_phone-calls.jsx';
import { Sip } from './_phone-sip.jsx';
import { Caller } from './_phone-caller.jsx';
import { UsTexts } from './_phone-us-texts.jsx';
import { SenderNames } from './_phone-names.jsx';
import { Rcs } from './_phone-rcs.jsx';

const PART = { sip: Sip, caller: Caller, a2p: UsTexts, names: SenderNames, rcs: Rcs };

function Texts({ onNumbers }) {
  const { product } = useOrkosi();
  const channels = useLoad(() => api.get(`${INBOX}/channels`, { product_slug: product.slug }), [product.slug]);
  return (
    <Load state={channels}>
      {(body) => {
        const ch = itemOf(body);
        const sms = (ch.channels || []).some((c) => c.kind === 'sms');
        return (
          <Conversations
            channel="sms"
            channels={ch}
            empty={
              sms ? null : (
                <Empty
                  icon="message-square"
                  title="No number takes texts yet"
                  action={
                    <Btn primary onClick={onNumbers}>
                      Go to the numbers
                    </Btn>
                  }
                >
                  Texts to your numbers arrive here, and you answer them here.
                </Empty>
              )
            }
          />
        );
      }}
    </Load>
  );
}

export default function MarketingPhone() {
  const { product, params } = useOrkosi();
  const [tab, setTab] = useState(params?.tab || 'numbers');
  const status = useLoad(() => api.get(`${PHONE}/status`), []);
  const overview = useLoad(() => api.get(`${PHONE}/overview`, { product: product.slug, released: 1 }), [product.slug], { every: 30000 });
  const Part = PART[tab];
  const o = itemOf(overview.data);
  const reload = () => {
    status.reload(true);
    overview.reload(true);
  };
  return (
    <Page>
      <Tabs
        label="Phone"
        value={tab}
        onChange={setTab}
        items={[
          { id: 'numbers', label: 'Numbers' },
          { id: 'texts', label: 'Messages' },
          { id: 'calls', label: 'Calls' },
          { id: 'sip', label: 'Your own phone system' },
          { id: 'caller', label: 'Your name on calls' },
          { id: 'a2p', label: 'Text messages in the US' },
          { id: 'names', label: 'Your name on texts' },
          { id: 'rcs', label: 'Messages with buttons' },
        ]}
      />
      {tab === 'texts' ? (
        <Texts onNumbers={() => setTab('numbers')} />
      ) : Part ? (
        <Part />
      ) : (
        <Load state={status}>
          {(s) => (
            <Load state={overview}>
              {() =>
                tab === 'calls' ? (
                  <Calls numbers={o.numbers} onNumbers={() => setTab('numbers')} />
                ) : (
                  <Numbers overview={o} status={itemOf(s)} reload={reload} onTab={setTab} />
                )
              }
            </Load>
          )}
        </Load>
      )}
    </Page>
  );
}
