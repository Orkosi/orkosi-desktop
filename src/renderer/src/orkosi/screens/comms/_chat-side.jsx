/**
 * _chat-side.jsx: who is writing in a chat (what they said about themselves, the pages they read) and what the
 * product's own Stripe account knows about them.
 * Routes: GET `…/user-chats/:id/stripe` (`fresh=1` asks Stripe again), POST `/stripe/resend-invoice`, `/stripe/cancel`,
 * `/stripe/coupon`, GET `…/user-chats/stripe/coupons`.
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { Badge, Copy, Facts, Icon, Load, Out, fmt, toneOf, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { visitorName } from './_parts.jsx';
import { PersonButton } from './_person.jsx';

function Stripe({ app, base, who }) {
  const state = useLoad(() => api.get(`${base}/stripe`), [base]);
  const [coupons, setCoupons] = useState(null);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const act = async (name, body, question, done) => {
    if (!(await confirm(question))) return;
    if (await run(() => api.post(`${base}/stripe/${name}`, body), done)) state.reload(true);
  };
  return (
    <Load state={state}>
      {(body) => {
        const f = itemOf(body) || {};
        const sub = f.subscription;
        const inv = f.invoice;
        return (
          <section className="ok-stack" aria-label="Stripe">
            <div className="row between">
              <h3>Stripe</h3>
              <button
                type="button"
                className="icon-btn"
                aria-label="Ask Stripe again"
                disabled={busy}
                onClick={async () => {
                  const fresh = await run(() => api.get(`${base}/stripe`, { fresh: 1 }));
                  if (fresh) state.setData(fresh);
                }}
              >
                <Icon name="refresh-cw" />
              </button>
            </div>
            {asking}
            {!f.connected && <p className="muted">No Stripe account connected to this product.</p>}
            {f.connected && !f.matched && (
              <p className="muted">{f.reason === 'no_email' ? 'No e-mail to match a Stripe customer.' : 'Not a Stripe customer yet.'}</p>
            )}
            {f.matched && (
              <>
                <Facts
                  items={[
                    ['Plan', sub?.plan],
                    ['Subscription', sub && <Badge tone={toneOf(sub.status)}>{fmt.words(sub.status)}</Badge>],
                    ['Each month', sub?.mrr_cents ? fmt.money(sub.mrr_cents, sub.currency) : null],
                    ['Customer since', fmt.date(sub?.since)],
                    [sub?.cancel_at_period_end ? 'Ends' : 'Renews', fmt.date(sub?.cancel_at_period_end ? sub.ends_at : sub?.renews_at)],
                    ['Coupon', sub?.discount],
                    [
                      'Last invoice',
                      inv && `${fmt.money(inv.amount_cents, inv.currency)}, ${inv.paid ? 'paid' : fmt.words(inv.status).toLowerCase()}`,
                    ],
                    [
                      'Card',
                      f.payment_method ? `${fmt.words(f.payment_method.brand)} ending in ${f.payment_method.last4}` : 'None on file',
                    ],
                  ]}
                />
                {f.customer && (
                  <div className="cm-actions">
                    {f.customer.url && <Out href={f.customer.url}>Open in Stripe</Out>}
                    {f.customer.id && <Copy text={f.customer.id} label="Copy customer id" />}
                  </div>
                )}
                {(f.events || []).slice(0, 5).map((e) => (
                  <p key={`${e.kind}${e.at}${e.object_id}`} className="muted">
                    {e.text}, {fmt.ago(e.at)}
                  </p>
                ))}
                {inv && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busy}
                    onClick={() =>
                      act(
                        'resend-invoice',
                        { confirm: true },
                        { title: 'Resend the invoice?', body: `Stripe e-mails the last invoice to ${who} again.`, yes: 'Resend invoice' },
                        'Invoice sent again.',
                      )
                    }
                  >
                    Resend invoice
                  </button>
                )}
                {sub && !sub.cancel_at_period_end && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busy}
                    onClick={() =>
                      act(
                        'cancel',
                        { confirm: true },
                        {
                          title: 'Cancel this subscription?',
                          body: `${who} keeps the plan until the end of what was paid. Then it ends and is not charged again.`,
                          yes: 'Cancel at period end',
                          danger: true,
                        },
                        'The subscription ends with this period.',
                      )
                    }
                  >
                    Cancel at period end
                  </button>
                )}
                {sub &&
                  (coupons ? (
                    <select
                      className="select select-sm"
                      aria-label="Pick a coupon"
                      value=""
                      onChange={(e) => {
                        const pick = coupons.find((c) => c.id === e.target.value);
                        if (pick)
                          act(
                            'coupon',
                            { coupon: pick.id },
                            {
                              title: `Give ${who} this coupon?`,
                              body: `${pick.label || pick.name || pick.id} on their subscription.`,
                              yes: 'Apply coupon',
                            },
                            'Coupon applied.',
                          );
                      }}
                    >
                      <option value="">{coupons.length ? 'Pick a coupon' : 'No coupon in your Stripe account'}</option>
                      {coupons.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label || c.name || c.id}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={busy}
                      onClick={async () => {
                        const got = await run(() => api.get(`/customer-apps/${app}/user-chats/stripe/coupons`));
                        if (got) setCoupons(listOf(got));
                      }}
                    >
                      Apply a coupon
                    </button>
                  ))}
              </>
            )}
          </section>
        );
      }}
    </Load>
  );
}

export function ChatSide({ app, base, c }) {
  const pages = [...(c.visitor_pages || [])].reverse().slice(0, 6);
  return (
    <aside className="cm-side" aria-label="Who is writing">
      <h3>{visitorName(c)}</h3>
      {c.visitor_verified_at ? (
        <span>
          <Badge tone="ok">Signed in to your product</Badge>
        </span>
      ) : (
        <span>
          <Badge>Not verified</Badge>
        </span>
      )}
      <Facts
        items={[
          ['E-mail', c.visitor_email ? `${c.visitor_email}${c.visitor_email_verified ? ' (confirmed)' : ''}` : 'No e-mail address'],
          ['Language', c.visitor_locale],
          ['Time zone', c.visitor_timezone],
          ['Last seen', c.visitor_online ? 'On your site now' : fmt.ago(c.visitor_last_seen_at)],
          ['User ID', c.visitor_user_id],
          ['Product', c.app_slug],
          ['Wrote from', c.page_title || c.page_url],
          ['Through', c.source === 'help_button' ? 'Help button' : 'Site chat'],
          ['First message', fmt.time(c.created_at)],
          ['First reply', c.first_reply_at ? fmt.time(c.first_reply_at) : 'Not yet'],
          ['Handled by', c.handled_by === 'ai' ? 'AI assistant' : 'Your team'],
        ]}
      />
      <PersonButton app={app} email={c.visitor_email} />
      {pages.length > 0 && (
        <section className="ok-stack">
          <h3>Pages they read</h3>
          {pages.map((p) => (
            <p key={`${p.url}${p.at}`} className="muted" title={p.url}>
              {p.title || p.url}, {fmt.ago(p.at)}
            </p>
          ))}
        </section>
      )}
      <Stripe app={app} base={base} who={visitorName(c)} />
    </aside>
  );
}
