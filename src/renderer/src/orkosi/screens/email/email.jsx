/**
 * E-mail › Overview: who can be written to, what was sent, how it was received, and who the e-mails come from.
 * Route: GET /email-marketing.
 */
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Columns, Facts, Icon, Load, Page, Panel, Stats, fmt, useLoad } from '../../kit.jsx';
import { count } from './_parts.jsx';

const MODES = {
  verified: ['Verified', 'ok', 'E-mails leave from your own address.'],
  on_behalf: ['Sent for you', 'warn', 'E-mails leave from an Orkosi address with your name on them until your own is verified.'],
  none: ['Not set', 'bad', 'Set who your e-mails come from before the first campaign.'],
};

export default function EmailOverview() {
  const { product, go } = useOrkosi();
  const state = useLoad(() => api.get('/email-marketing', { product_slug: product?.slug }), [product?.slug]);
  return (
    <Page
      actions={
        <>
          <button type="button" className="btn" onClick={() => go('email-contacts', { open: 'import' })}>
            <Icon name="upload" /> Import contacts
          </button>
          <button type="button" className="btn btn-primary" onClick={() => go('email-campaigns', { open: 'new' })}>
            <Icon name="plus" /> New campaign
          </button>
        </>
      }
    >
      <Load state={state}>
        {(body) => {
          const { contacts = {}, campaigns = {}, last_30d: month = {}, sender = {}, quota = {}, price = {} } = itemOf(body) || {};
          const [word, tone, sentence] = MODES[sender.mode] || MODES.none;
          const delivered = Number(month.delivered || 0);
          return (
            <div className="ok-stack">
              <Stats
                items={[
                  {
                    label: 'Subscribed contacts',
                    value: fmt.num(contacts.subscribed || 0),
                    hint: `${fmt.num(contacts.total || 0)} in all, ${fmt.num(contacts.new_30d || 0)} new in 30 days`,
                  },
                  { label: 'E-mails sent', value: fmt.num(month.sent || 0), hint: 'in the last 30 days' },
                  {
                    label: 'Open rate',
                    value: delivered ? fmt.pct(month.opened / delivered) : 'None yet',
                    hint: 'of the e-mails delivered',
                  },
                  {
                    label: 'Click rate',
                    value: delivered ? fmt.pct(month.clicked / delivered) : 'None yet',
                    hint: 'of the e-mails delivered',
                  },
                ]}
              />
              <Columns>
                <Panel
                  title="Who your e-mails come from"
                  actions={
                    <button type="button" className="btn btn-sm" onClick={() => go('email-sender')}>
                      Manage sender
                    </button>
                  }
                >
                  <Facts
                    items={[
                      [
                        'State',
                        <Badge key="state" tone={tone}>
                          {word}
                        </Badge>,
                      ],
                      ['From', sender.from],
                      ['Can still send today', quota.daily ? `${fmt.num(quota.remaining)} of ${fmt.num(quota.daily)}` : null],
                      ['Price', price.credits_per_email ? `${price.credits_per_email} credits an e-mail` : null],
                    ]}
                  />
                  <p className="muted">{sentence}</p>
                </Panel>
                <Panel
                  title="Campaigns"
                  actions={
                    <button type="button" className="btn btn-sm" onClick={() => go('email-campaigns')}>
                      All campaigns
                    </button>
                  }
                >
                  <Facts
                    items={[
                      ['Drafts', fmt.num(campaigns.drafts || 0)],
                      ['Scheduled or sending', fmt.num(campaigns.active || 0)],
                      ['Sent', fmt.num(campaigns.sent || 0)],
                      ['Came back in 30 days', count(month.bounced, 'e-mail', 'e-mails')],
                      ['Marked as spam in 30 days', count(month.complained, 'e-mail', 'e-mails')],
                    ]}
                  />
                </Panel>
              </Columns>
              <Panel
                title="Contacts"
                actions={
                  <button type="button" className="btn btn-sm" onClick={() => go('email-contacts')}>
                    Open contacts
                  </button>
                }
              >
                <Facts
                  items={[
                    ['Not subscribed', fmt.num(contacts.not_subscribed || 0)],
                    ['Unsubscribed', fmt.num(contacts.unsubscribed || 0)],
                    ['Bounced', fmt.num(contacts.bounced || 0)],
                    ['Lists', fmt.num(contacts.lists || 0)],
                  ]}
                />
              </Panel>
            </div>
          );
        }}
      </Load>
    </Page>
  );
}
