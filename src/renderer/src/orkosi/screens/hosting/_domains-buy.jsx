/**
 * _domains-buy.jsx — getting a new domain, paid from credits: searching a name and its price, or one of the short
 * names Orkosi already owns. The domain is then connected to this product by itself.
 *
 *   GET  /api/domain-purchases/entitlement      may this workspace buy, and the owner's details used last
 *   POST /api/domain-purchases/search           { query } → { exact, results }
 *   POST /api/domain-purchases/quote            { domain } the price now, after it changed
 *   POST /api/domain-purchases                  { domain, app_id, contact, accepted_price_cents, auto_renew }
 *   GET  /api/domain-store · /domain-store/access
 *   POST /api/domain-store/:domain/buy          { accepted_price_cents, app_id }
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Icon, Load, Modal, Panel, Table, Toggle, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Btn, Note, useCanManage } from './_parts.jsx';
import { Contact, contactReady, startContact } from './_domains-contact.jsx';

/** free, taken, or not known: the registry did not always answer, and that is not "taken". */
const stateOf = (r) =>
  r.state || (r.available ? 'free' : ['UNKNOWN', 'DONT_KNOW', 'PENDING'].includes(r.availability) ? 'unknown' : 'taken');

function Checkout({ app, item, prefill, onClose, onBought }) {
  const { go } = useOrkosi();
  const [contact, setContact] = useState(startContact(prefill));
  const [renew, setRenew] = useState(true);
  const [price, setPrice] = useState(item.price_cents);
  const [sure, setSure] = useState(false);
  const [problem, setProblem] = useState(null);
  const { run, busy } = useAct();
  const buy = async () => {
    setProblem(null);
    const out = await run(async () => {
      try {
        return await api.post('/domain-purchases', {
          domain: item.domain,
          years: 1,
          app_id: app.id,
          contact,
          accepted_price_cents: price,
          auto_renew: renew,
        });
      } catch (err) {
        // (a price that moved is asked again, so nobody pays one they did not see)
        if (err.code === 'PRICE_CHANGED') {
          const now = itemOf(await api.post('/domain-purchases/quote', { domain: item.domain }));
          setPrice(now.price_cents);
          return { stop: { message: `The price changed to ${fmt.money(now.price_cents)}. Check it and buy again.` } };
        }
        return { stop: { message: err.message, credits: err.code === 'INSUFFICIENT_CREDITS' } };
      }
    });
    setSure(false);
    if (out?.stop) return setProblem(out.stop);
    return out && onBought(`${item.domain} is being registered. It is usually ready in a few minutes.`);
  };
  const cost = fmt.money(price);
  if (sure)
    return (
      <Modal title={`Buy ${item.domain} for ${cost}?`} onClose={() => setSure(false)} onSubmit={buy} yes={`Buy for ${cost}`} busy={busy}>
        <p>
          {cost} is taken from your credits now, for one year. A registration is final and cannot be given back once the registry accepts
          it. If the registry refuses, your credits come back by themselves.
        </p>
      </Modal>
    );
  return (
    <Modal
      title={`Buy ${item.domain}`}
      hint="The domain is registered in the name below. Privacy protection hides these details from the public."
      onClose={onClose}
      onSubmit={() => setSure(true)}
      yes={`Continue, ${cost}`}
      disabled={!contactReady(contact)}
      wide
    >
      {problem && (
        <Note tone="bad">
          <p>{problem.message}</p>
          {problem.credits && (
            <p>
              <button type="button" className="ok-out" onClick={() => go('plan')}>
                Get more credits
              </button>
            </p>
          )}
        </Note>
      )}
      <Contact value={contact} onChange={setContact} />
      <Toggle
        label="Renew it by itself"
        hint={`From your credits before it ends${item.renewal_price_cents ? `, ${fmt.money(item.renewal_price_cents)} a year` : ''}. We remind you 30 days before.`}
        checked={renew}
        onChange={setRenew}
      />
    </Modal>
  );
}

function Search({ app, may, onBought }) {
  const { product } = useOrkosi();
  const can = useCanManage() && may.registers_here !== false;
  const [query, setQuery] = useState(product.name);
  const [found, setFound] = useState(null);
  const [buying, setBuying] = useState(null);
  const { run, busy } = useAct();
  const search = async () => {
    const out = await run(() => api.post('/domain-purchases/search', { query: query.trim() }));
    if (out) setFound(itemOf(out));
  };
  const rows = found ? [found.exact, ...(found.results || [])].filter(Boolean) : [];
  return (
    <div className="ok-stack">
      {may.registers_here === false && <Note>{may.stage_note}</Note>}
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          if (query.trim().length > 1 && !busy) search();
        }}
      >
        <input
          className="input"
          aria-label="Domain to search"
          value={query}
          placeholder="myshop or myshop.com"
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="submit" className="btn btn-primary" disabled={busy || query.trim().length < 2}>
          <Icon name={busy ? 'loader-circle' : 'search'} className={busy ? 'spin' : ''} /> Search
        </button>
      </form>
      {found && (
        <Table
          label="Domains found"
          rows={rows}
          keyOf={(r) => r.domain}
          empty="No domain was found for that."
          cols={[
            { key: 'domain', label: 'Domain' },
            {
              key: 'state',
              label: '',
              render: (r) =>
                ({
                  free: <Badge tone="ok">Free</Badge>,
                  unknown: <Badge tone="warn">Could not check</Badge>,
                  taken: <Badge>{r.reason || 'Taken'}</Badge>,
                })[stateOf(r)],
            },
            {
              key: 'price',
              label: 'Price',
              align: 'right',
              render: (r) =>
                r.available && (
                  <span className="ho-cell">
                    <span>{fmt.money(r.price_cents)}</span>
                    {r.renewal_price_cents && <span className="muted">then {fmt.money(r.renewal_price_cents)} a year</span>}
                  </span>
                ),
            },
            {
              key: 'buy',
              label: '',
              align: 'right',
              render: (r) => can && r.available && <Btn onClick={() => setBuying(r)}>Buy</Btn>,
            },
          ]}
        />
      )}
      {buying && (
        <Checkout
          app={app}
          item={buying}
          prefill={may.contact_prefill}
          onClose={() => setBuying(null)}
          onBought={(said) => {
            setBuying(null);
            setFound(null);
            onBought(said);
          }}
        />
      )}
    </div>
  );
}

function ReadyMade({ app, onBought }) {
  const can = useCanManage();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [all, setAll] = useState(false);
  const state = useLoad(async () => {
    const [list, access] = await Promise.all([
      api.get('/domain-store').catch((err) => {
        if (err.status === 404) return []; // the store is switched off: nothing for sale, not an error
        throw err;
      }),
      api.get('/domain-store/access').then(itemOf, () => null),
    ]);
    return { list, access };
  }, []);
  const get = async (d, price) => {
    const cost = fmt.money(price);
    if (
      !(await confirm({
        title: `Buy ${d.domain} for ${cost}?`,
        body: `${cost} is taken from your credits now, and it is not given back. The domain is yours at once, for a year, and is connected to this product by itself.`,
        yes: `Buy for ${cost}`,
      }))
    )
      return;
    if (await run(() => api.post(`/domain-store/${seg(d.domain)}/buy`, { accepted_price_cents: price, app_id: app.id }))) {
      state.reload(true);
      onBought(`${d.domain} is yours and is being connected to this product.`);
    }
  };
  return (
    <Panel
      title="Ready-made domains"
      hint="Short names Orkosi already owns, each with a brand ready to use. Yours the moment you buy one."
      flush
    >
      {asking}
      <Load state={state}>
        {({ list, access }) => {
          const rows = listOf(list).filter((d) => d.available !== false);
          const locked = access?.allowed === false;
          return (
            <>
              {locked && (
                <div className="ok-none">
                  <Note tone="warn">{access.reason || 'Ready-made domains cannot be bought here right now.'}</Note>
                </div>
              )}
              <Table
                label="Ready-made domains"
                rows={all ? rows : rows.slice(0, 5)}
                keyOf={(d) => d.domain}
                empty="None is for sale at the moment."
                cols={[
                  {
                    key: 'domain',
                    label: 'Domain',
                    render: (d) => (
                      <span className="ho-cell">
                        <span>{d.domain}</span>
                        <span className="muted">{d.tagline}</span>
                      </span>
                    ),
                  },
                  { key: 'price', label: 'Price', align: 'right', render: (d) => fmt.money((d.price || list.meta?.price)?.cents) },
                  {
                    key: 'get',
                    label: '',
                    align: 'right',
                    render: (d) =>
                      can && (
                        <Btn
                          busy={busy || locked}
                          aria-label={`Get this domain: ${d.domain}`}
                          onClick={() => get(d, (d.price || list.meta?.price)?.cents)}
                        >
                          Get this domain
                        </Btn>
                      ),
                  },
                ]}
              />
              {rows.length > 5 && (
                <div className="ho-pager">
                  <Btn onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${rows.length}`}</Btn>
                </div>
              )}
            </>
          );
        }}
      </Load>
    </Panel>
  );
}

export function Buy({ app, onBought }) {
  const { go } = useOrkosi();
  const may = useLoad(async () => itemOf(await api.get('/domain-purchases/entitlement')), []);
  return (
    <>
      <Panel
        title="Buy a new domain"
        hint="Registered in your name, then connected to this product with HTTPS by itself. Paid from your credits."
      >
        <Load state={may}>
          {(data) =>
            data.allowed ? (
              <Search app={app} may={data} onBought={onBought} />
            ) : (
              <Note tone="warn">
                <p>{data.reason}</p>
                {data.code !== 'FEATURE_OFF' && (
                  <p>
                    <button type="button" className="ok-out" onClick={() => go('plan')}>
                      See the plans
                    </button>
                  </p>
                )}
              </Note>
            )
          }
        </Load>
      </Panel>
      <ReadyMade app={app} onBought={onBought} />
    </>
  );
}
