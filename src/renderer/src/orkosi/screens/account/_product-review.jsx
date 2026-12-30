/**
 * _product-review.jsx — the last screen of a new product: its name, look and kind, how it is paid, and starting it.
 *
 *   GET  /api/billing/products/quote?product_type=    { data: { kind: included|billed_line|not_allowed, message, line, card_required } }
 *   GET  /api/onboarding/brand/state                  { data: { open_draft_id, brand_name, … } }  a start left half way
 *   PUT  /api/products/drafts                         { draft_state, draft_step } → { data: { draftId } }
 *   POST /api/onboarding/brand/state                  the same answers, where the launch reads them
 *   POST /api/onboarding/wizard/complete              creates the product and begins its setup → { data: { app_id } }
 *   GET  /api/apps                                    the new product's name in addresses
 *
 * New subscription lines use the website's price confirmation and card flow. The desktop saves the draft
 * before opening that step and only reads the catalogue on return.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { call } from '../../../desktop.js';
import { Columns, Field, Icon, Load, Panel, Picture, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Note, hostOf } from './_parts.jsx';
import { Audience, Layout, Look, ProductGoals } from './_product-choices.jsx';
import { draftOf, launchOf, stateOf, reviewed, layoutFacts, LANGUAGES } from './_products.js';

export function Review({ from, kinds, brands, onDone }) {
  const { go, toast, origin, reloadProducts, setProduct } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [a, setA] = useState(from);
  const [payment, setPayment] = useState(null);
  const [started, setStarted] = useState(null);
  const [waiting, setWaiting] = useState(false);
  const layoutKey = JSON.stringify(layoutFacts(a));
  const change = (patch) => {
    const next = { ...a, ...patch };
    if (JSON.stringify(layoutFacts(next)) !== layoutKey) next.layout = '';
    setA(next);
  };
  const set = (key) => (e) => change({ [key]: e.target.value });
  const markets = useLoad(async () => {
    const meta = (await api.get('/onboarding/wizard/market-tags'))?.meta;
    return {
      ...meta,
      markets: Array.isArray(meta?.markets) ? meta.markets.filter((row) => row?.code && row.label && LANGUAGES[row.locale]) : [],
    };
  }, []);
  const values = reviewed(a, markets.data);
  const features = a.goals.join(',');
  const quote = useLoad(
    async () => itemOf(await api.get('/billing/products/quote', { product_type: a.type || undefined, features })),
    [a.type, features],
  );
  const kept = useLoad(() => api.get('/onboarding/brand/state').then(itemOf, () => null), []);
  // (a website can only become a kind that has pages; a kind that is not sold yet is not offered)
  const offered = kinds.filter((k) => k.in_catalogue && !k.coming_soon && (!a.importId || k.kind === 'app'));
  const chosen = offered.find((k) => k.slug === a.type);
  const q = quote.data;
  const paid = q?.kind === 'billed_line';
  const refused = q?.kind === 'not_allowed';
  const ok = a.name.trim() && chosen && !kept.loading && !markets.loading && (paid || q?.kind === 'included');

  // The host id of a paid launch is the draft row. Never guess from a name or the newest product.
  const open = async (result) => {
    const products = await run(reloadProducts);
    if (!products) return;
    const product = products.find(
      (p) =>
        p.appId &&
        (result.app_id ? p.appId === String(result.app_id) : result.customer_app_id && p.hostingId === String(result.customer_app_id)),
    );
    if (!product) {
      if (payment) setWaiting(true);
      else onDone();
      return;
    }
    setProduct(product.slug);
    go('setup');
  };
  const save = async () => {
    const draft = itemOf(await api.put('/products/drafts', draftOf(values)));
    if (!/^[1-9]\d*$/.test(String(draft?.draftId))) throw new Error('The draft could not be saved. Try again.');
    await api.post('/onboarding/brand/state', stateOf(values));
    return draft;
  };
  const start = async (saveOnly = false) => {
    const other = kept.data?.open_draft_id && kept.data.brand_name && kept.data.brand_name !== a.name.trim();
    const replaces = other ? ` It takes the place of "${kept.data.brand_name}", which you began and did not finish.` : '';
    const yes = await confirm(
      saveOnly
        ? {
            title: 'Save this draft?',
            body: `You can resume it from New product. Nothing will be started or charged.${replaces}`,
            yes: 'Save draft',
          }
        : paid
          ? {
              title: `Pay for ${a.name.trim()} in the browser?`,
              body: `${q.message} Your answers are saved and the last step opens in your browser.${replaces}`,
              yes: 'Save and open the browser',
            }
          : {
              title: `Start ${a.name.trim()}?`,
              body: `${q.message} Orkosi sets up its hosting, database and address, then builds the first pages with your credits.${replaces}`,
              yes: 'Start building',
            },
    );
    if (!yes) return;
    if (saveOnly) {
      if (await run(save, 'Draft saved.')) onDone();
      return;
    }
    const made = await run(async () => {
      const draft = await save();
      if (paid) {
        const url = `${origin}/onboarding/wizard/${draft.draftId}`;
        setPayment({ url, customer_app_id: draft.draftId });
        await call('open:external', url);
        return null;
      }
      return itemOf(await api.post('/onboarding/wizard/complete', launchOf(values, draft.draftId), undefined, { slow: true }));
    });
    if (!made) return;
    setStarted(made);
    api.post('/onboarding/brand/state', stateOf(values, true)).catch(() => {}); // (started: the kept answers are finished)
    toast(`${a.name.trim()} is being set up.`, 'ok');
    await open(made);
  };
  if (started || payment)
    return (
      <Note
        title={started ? 'Your product is being set up' : 'Finish it in your browser'}
        action={
          <span className="row">
            {payment && (
              <button type="button" className="btn" disabled={busy} onClick={() => run(() => call('open:external', payment.url))}>
                Open it again
              </button>
            )}
            <button type="button" className="btn" disabled={busy} onClick={onDone}>
              All products
            </button>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => open(started || payment)}>
              {started ? 'Check setup' : 'I am done, look again'}
            </button>
          </span>
        }
      >
        {started
          ? 'Check setup to see how far it has come.'
          : waiting
            ? 'This product has not appeared yet. Finish in your browser or check again in a moment.'
            : `Your answers for ${a.name.trim()} are saved. Finish the last step in your browser, then check here.`}
      </Note>
    );
  return (
    <>
      {asking}
      <Panel title="Your product">
        <Field label="Name">
          <input className="input" maxLength={60} value={a.name} onChange={set('name')} />
        </Field>
        {a.names?.length > 1 && (
          <div className="ac-bar" role="group" aria-label="Proposed names">
            <span className="muted">Proposed:</span>
            {a.names.map((n) => (
              <button key={n} type="button" className="btn btn-sm" aria-pressed={a.name === n} onClick={() => change({ name: n })}>
                {n}
              </button>
            ))}
          </div>
        )}
        <Field label="Tagline" hint="The line under its name">
          <input className="input" maxLength={120} value={a.tagline} onChange={set('tagline')} />
        </Field>
        <Field label="Description" hint="What the first version should do">
          <textarea className="input" rows={3} maxLength={5000} value={a.description} onChange={set('description')} />
        </Field>
        <Field label="Who it is for">
          <input className="input" maxLength={500} value={a.audience} onChange={set('audience')} />
        </Field>
        <Field label="What it is" hint={chosen?.tagline}>
          <select
            className="input select"
            value={chosen ? a.type : ''}
            onChange={(e) => change({ type: e.target.value, typeSource: a.importId ? 'user' : null })}
          >
            {!chosen && <option value="">Pick one</option>}
            {offered.map((k) => (
              <option key={k.slug} value={k.slug}>
                {k.name}
              </option>
            ))}
          </select>
        </Field>
        {a.importId && !chosen && (
          <Note tone="warn" title="What kind of website is this?">
            We could not tell for sure from {hostOf(a.sourceUrl)}. Pick what fits it best.
          </Note>
        )}
      </Panel>
      <Audience answers={a} change={change} catalogue={markets.data} />
      {!markets.loading && !markets.data?.markets?.length && (
        <button type="button" className="btn btn-sm" onClick={() => markets.reload()}>
          Retry markets
        </button>
      )}
      <ProductGoals answers={a} change={change} />
      <Panel title="Its brand" hint="You can change all of it later in the brand kit.">
        {brands.length > 0 && (
          <Field label="Brand">
            <select className="input select" value={a.brandId} onChange={set('brandId')}>
              <option value="">A new brand with this name</option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        {a.cloneMode !== 'faithful' && <Look answers={a} change={change} from={from} />}
        <Columns>
          <Field label="Main colour">
            <input className="ac-colour" type="color" value={a.primary} onChange={set('primary')} />
          </Field>
          <Field label="Accent colour">
            <input className="ac-colour" type="color" value={a.accent} onChange={set('accent')} />
          </Field>
        </Columns>
        {a.logoUrl && (
          <div className="ac-bar">
            <Picture src={a.logoUrl} size={48} fit="contain" alt="Logo" /> <span className="muted">The logo of your website</span>
          </div>
        )}
      </Panel>
      {!a.importId && <Layout key={layoutKey} answers={a} change={change} />}
      <Panel title="What it costs">
        <Load state={quote}>
          {() => (
            <div className="ac-stack">
              <p>{q.message}</p>
              <div className="row end">
                <button
                  type="button"
                  className="btn"
                  disabled={busy || !a.name.trim() || !chosen || kept.loading || markets.loading}
                  onClick={() => start(true)}
                >
                  Save for later
                </button>
                {refused && (
                  <button type="button" className="btn" onClick={() => go('plan')}>
                    See the plans
                  </button>
                )}
                <button type="button" className="btn btn-primary" onClick={() => start()} disabled={busy || !ok}>
                  {busy && <Icon name="loader-circle" className="spin" />}{' '}
                  {paid ? 'Pay and start in the browser' : busy ? 'Starting your product' : 'Start building'}
                </button>
              </div>
            </div>
          )}
        </Load>
      </Panel>
    </>
  );
}
