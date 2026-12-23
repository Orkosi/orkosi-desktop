/**
 * _person.jsx: "See full history", one profile per person across the workspace, from an address a chat or a lead
 * already shows. The address travels in the body, never in the route.
 * Routes: POST /email-marketing/people/profile (it only reads), GET /email-marketing/people/settings,
 * POST /email-marketing/people/optin, PATCH /email-marketing/contacts/:id { status }.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Facts, Load, Modal, Rows, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';

const STATE = {
  subscribed: ['Subscribed', 'ok', 'Campaigns reach this person.'],
  not_subscribed: ['Not subscribed', 'muted', 'This person has not agreed to marketing e-mails. Campaigns skip them until they confirm.'],
  unsubscribed: ['Unsubscribed', 'muted', 'This person unsubscribed. Campaigns skip them.'],
  bounced: ['Bounced', 'bad', 'E-mails to this address bounced. Campaigns skip it.'],
  complained: ['Marked as spam', 'bad', 'This person marked an e-mail as spam. Campaigns skip them.'],
};
const KIND = {
  lead: ['Contact form', 'file-text'],
  chat: ['Chat', 'message-square'],
  campaign: ['Campaign', 'megaphone'],
  account: ['Account', 'user-plus'],
  payment: ['Payment', 'credit-card'],
  inbox: ['Inbox', 'inbox'],
  booking: ['Booking', 'calendar-check'],
};
const SOURCE = {
  contact_form: 'Contact form',
  chat: 'Site chat',
  signup: 'Product sign-up',
  payment: 'Payment',
  booking: 'Booking',
  manual: 'Added by hand',
  import: 'Imported',
  csv: 'Imported',
  api: 'Added by your product',
};
const sourceOf = (s) => SOURCE[s] || fmt.words(s);
const titleOf = (e) =>
  e.kind === 'payment'
    ? `Payment of ${fmt.money(e.amount_cents, e.currency)}`
    : e.kind === 'contact_added'
      ? `Added to your contacts (${sourceOf(e.detail).toLowerCase()})`
      : e.title;

function Person({ app, email, onClose }) {
  const who = useLoad(() => api.post('/email-marketing/people/profile', { email, app_id: app }), [email, app]);
  const settings = useLoad(() => api.get('/email-marketing/people/settings'), []);
  const { toast } = useOrkosi();
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const optin = itemOf(settings.data)?.optin;
  if (asking) return asking;
  return (
    <Modal title="Everything about this person" hint="What they did across your workspace, in one place." wide onClose={onClose}>
      <Load state={who}>
        {(body) => {
          const p = itemOf(body);
          const state = STATE[p.contact?.status];
          const mark = async () => {
            const yes = await confirm({
              title: 'Mark as subscribed?',
              body: "Do this only if this person told you they want your marketing e-mails. We keep a record that you confirmed it, with today's date.",
              yes: 'Mark as subscribed',
            });
            if (
              yes &&
              (await run(() => api.patch(`/email-marketing/contacts/${p.contact.id}`, { status: 'subscribed' }), 'Marked as subscribed.'))
            )
              who.reload(true);
          };
          const ask = async () => {
            const yes = await confirm({
              title: 'Send the confirmation e-mail?',
              body: `It goes to ${p.email} and asks this person to agree with one click. It costs the same as one campaign e-mail.`,
              yes: 'Send',
            });
            if (yes) {
              const out = itemOf(await run(() => api.post('/email-marketing/people/optin', { contact_ids: [p.contact.id], app_id: app })));
              if (out)
                toast(out.sent ? 'The confirmation e-mail was sent.' : 'Nothing was sent to this person.', out.sent ? 'ok' : undefined);
              who.reload(true);
            }
          };
          return (
            <>
              <Facts
                items={[
                  ['Name', p.person?.name],
                  ['E-mail', p.email],
                  ['Phone', p.person?.phone],
                  ['Came from', (p.sources_seen || []).map((s) => sourceOf(s.source)).join(', ')],
                  ['Lists', (p.lists || []).map((l) => l.name).join(', ')],
                ]}
              />
              {state ? (
                <p>
                  <Badge tone={state[1]}>{state[0]}</Badge> <span className="muted">{state[2]}</span>
                </p>
              ) : (
                <p className="muted">This address is not in your contacts, so campaigns do not reach it.</p>
              )}
              {p.contact?.status === 'not_subscribed' && (
                <div className="row">
                  {optin?.enabled && (
                    <button type="button" className="btn btn-sm" disabled={busy} onClick={ask}>
                      Send confirmation e-mail
                    </button>
                  )}
                  <button type="button" className="btn btn-sm" disabled={busy} onClick={mark}>
                    Mark as subscribed
                  </button>
                </div>
              )}
              <Rows
                empty="Nothing yet. When this person writes to you, signs up, pays, books or receives a campaign, it shows here."
                items={(p.timeline || []).map((e, n) => ({
                  id: n,
                  icon: KIND[e.kind]?.[1] || 'user',
                  title: titleOf(e),
                  sub: [KIND[e.kind]?.[0] || 'Audience', e.product?.name, e.kind === 'contact_added' ? '' : e.detail]
                    .filter(Boolean)
                    .join(' · '),
                  right: fmt.time(e.at),
                }))}
              />
            </>
          );
        }}
      </Load>
    </Modal>
  );
}

export function PersonButton({ app, email }) {
  const [open, setOpen] = useState(false);
  if (!email) return null;
  return (
    <>
      <button type="button" className="btn btn-sm" onClick={() => setOpen(true)}>
        See full history
      </button>
      {open && <Person app={app} email={email} onClose={() => setOpen(false)} />}
    </>
  );
}
