/**
 * _buy.jsx — the packs of credits on sale and buying one. The price is the server's, with the first-pack offer when
 * there is one; paying is the payment provider's page in the person's browser.
 * Routes: GET /credits/packages, GET /credits/offer, POST /credits/purchase.
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Icon, Load, Panel, Toggle, fmt, useLoad } from '../../kit.jsx';
import { Note } from './_parts.jsx';
import { usd } from './_words.js';

export function Buy({ gate, pay }) {
  const { go } = useOrkosi();
  const [refill, setRefill] = useState(false);
  const state = useLoad(async () => {
    const [packs, offer] = await Promise.all([api.get('/credits/packages'), api.get('/credits/offer').catch(() => null)]);
    return { packs: listOf(packs), offer: itemOf(offer)?.offer || null };
  }, []);
  if (gate && gate.allowed === false)
    return (
      <Panel title="Buy credits">
        <Note
          tone="info"
          action={
            <button type="button" className="btn btn-sm btn-primary" onClick={() => go('plan')}>
              See the plans
            </button>
          }
        >
          {gate.message || 'Credits are sold to an account with a paid plan.'}
        </Note>
      </Panel>
    );
  const buy = (pack) =>
    pay.open(
      () =>
        api.post('/credits/purchase', {
          package_slug: pack.slug,
          ...(refill ? { save_payment_method: true, enable_auto_topup: true } : {}),
        }),
      'The payment page',
    );
  return (
    <Panel
      title="Buy credits"
      hint="Credits pay for AI usage across every product. You pay in your browser and the credits land right after."
    >
      <Load state={state}>
        {({ packs, offer }) => (
          <div className="ok-stack">
            {offer && (
              <Note tone="ok" title={`${offer.discount_pct}% off your first pack.`}>
                {fmt.time(offer.ends_at) ? `Until ${fmt.time(offer.ends_at)}.` : ''}
              </Note>
            )}
            <div className="bl-packs">
              {packs.map((pack) => {
                const cut = offer?.packs?.find((p) => p.slug === pack.slug);
                return (
                  <article key={pack.slug} className="bl-pack" aria-label={pack.name}>
                    <header>
                      <h3>{pack.label || pack.name}</h3>
                      {pack.is_popular && <Badge tone="info">Popular</Badge>}
                    </header>
                    <p className="bl-price">
                      {usd(cut?.offer_price_cents ?? pack.price_cents)} {cut && <s className="muted">{usd(cut.list_price_cents)}</s>}
                    </p>
                    <button
                      type="button"
                      className={`btn ${pack.is_popular ? 'btn-primary' : ''}`}
                      disabled={pay.busy}
                      onClick={() => buy(pack)}
                    >
                      Buy in the browser <Icon name="external-link" size={12} />
                    </button>
                  </article>
                );
              })}
            </div>
            <Toggle
              checked={refill}
              onChange={setRefill}
              label="Keep this card and turn on auto top-up"
              hint="The same pack is bought again when the balance runs low. You can turn it off below at any time."
            />
          </div>
        )}
      </Load>
    </Panel>
  );
}
