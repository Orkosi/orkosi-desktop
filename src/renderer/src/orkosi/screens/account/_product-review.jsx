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
 * A start that opens a new line on the subscription needs the person's yes sent in a way the app's requests cannot
 * carry (a header of its own), and its card on Orkosi's payment page: the answers are saved and that last step is
 * done in the browser.
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { call } from '../../../desktop.js';
import { Columns, Field, Icon, Load, Panel, Picture, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Note, hostOf } from './_parts.jsx';
import { draftOf, launchOf, stateOf } from './_products.js';

export function Review({ from, kinds, brands, onDone }) {
  const { go, toast, origin, reloadProducts, setProduct } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [a, setA] = useState(from);
  const [paying, setPaying] = useState(false); // the last step is open in the browser
  const set = (key) => (e) => setA({ ...a, [key]: e.target.value });
  const quote = useLoad(async () => itemOf(await api.get('/billing/products/quote', { product_type: a.type || undefined })), [a.type]);
  const kept = useLoad(() => api.get('/onboarding/brand/state').then(itemOf, () => null), []);
  // (a website can only become a kind that has pages; a kind that is not sold yet is not offered)
  const offered = kinds.filter((k) => k.in_catalogue && !k.coming_soon && (!a.importId || k.kind === 'app'));
  const chosen = offered.find((k) => k.slug === a.type);
  const q = quote.data;
  const paid = q?.kind === 'billed_line';
  const refused = q?.kind === 'not_allowed';
  const ok = a.name.trim() && chosen && q && !refused;

  const open = async (appId) => {
    await reloadProducts();
    const app = listOf(await api.get('/apps', { limit: 200 }).catch(() => null), 'apps').find((x) => String(x.id) === String(appId));
    if (!app?.slug) return onDone(); // (its hosting is not listed yet: the list of products shows it being set up)
    setProduct(app.slug);
    go('setup');
  };
  const start = async () => {
    const other = kept.data?.open_draft_id && kept.data.brand_name && kept.data.brand_name !== a.name.trim();
    const replaces = other ? ` It takes the place of "${kept.data.brand_name}", which you began and did not finish.` : '';
    const yes = await confirm(
      paid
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
    const made = await run(async () => {
      const draft = itemOf(await api.put('/products/drafts', draftOf(a)));
      await api.post('/onboarding/brand/state', stateOf(a));
      if (paid) {
        await call('open:external', `${origin}/onboarding/wizard/${draft.draftId}`);
        return { inBrowser: true };
      }
      return itemOf(await api.post('/onboarding/wizard/complete', launchOf(a, draft.draftId)));
    });
    if (!made) return;
    if (made.inBrowser) return setPaying(true);
    api.post('/onboarding/brand/state', stateOf(a, true)).catch(() => {}); // (started: the kept answers are finished)
    toast(`${a.name.trim()} is being set up.`, 'ok');
    await open(made.app_id);
  };
  if (paying)
    return (
      <Note
        title="Finish it in your browser"
        action={
          <button type="button" className="btn btn-primary" onClick={onDone}>
            I am done, look again
          </button>
        }
      >
        Your answers for {a.name.trim()} are there, on the last step. Once it is paid the product shows in your list.
      </Note>
    );
  return (
    <>
      {asking}
      <Panel title="Your product">
        <Field label="Name">
          <input className="input" maxLength={120} value={a.name} onChange={set('name')} />
        </Field>
        {a.names?.length > 1 && (
          <div className="ac-bar" role="group" aria-label="Proposed names">
            <span className="muted">Proposed:</span>
            {a.names.map((n) => (
              <button key={n} type="button" className="btn btn-sm" aria-pressed={a.name === n} onClick={() => setA({ ...a, name: n })}>
                {n}
              </button>
            ))}
          </div>
        )}
        <Field label="Tagline" hint="The line under its name">
          <input className="input" maxLength={200} value={a.tagline} onChange={set('tagline')} />
        </Field>
        <Field label="What it is" hint={chosen?.tagline}>
          <select
            className="input select"
            value={chosen ? a.type : ''}
            onChange={(e) => setA({ ...a, type: e.target.value, typeSource: a.importId ? 'user' : null })}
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
      <Panel title="What it costs">
        <Load state={quote}>
          {() => (
            <div className="ac-stack">
              <p>{q.message}</p>
              <div className="row end">
                {refused && (
                  <button type="button" className="btn" onClick={() => go('plan')}>
                    See the plans
                  </button>
                )}
                <button type="button" className="btn btn-primary" onClick={start} disabled={busy || !ok}>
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
