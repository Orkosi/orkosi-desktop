/**
 * store.jsx: Store. The products the online store sells (names, pictures, prices and stock), the orders buyers paid
 * for, and the checkout: whether the store is on, its currency, the tax and the shipping added at checkout.
 * Routes (`/customer-apps/:app/store`): GET the store, PUT /shop; the tabs name their own (`_store-*.jsx`).
 * The service keeps stores behind its own switch: `available: false` then shows the website's card and nothing to
 * press. Reads need a member of the workspace, writes an admin (`role` in the answer), as on the website.
 */
import { useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Empty, Facts, Load, Page, Panel, Tabs, Toggle, fmt, useLoad, useTab } from '../../kit.jsx';
import { Btn, FormModal, useDo, withApp } from './_parts.jsx';
import { Products } from './_store-products.jsx';
import { Orders } from './_store-orders.jsx';
import { CURRENCIES, OFF_TITLE, OFF_WORDS, checkoutBody, checkoutLine, countsLine } from './store-model.js';
import './store.css';

const TABS = [
  { id: 'products', label: 'Products' },
  { id: 'orders', label: 'Orders' },
  { id: 'checkout', label: 'Checkout' },
];

/** Before the store exists: its name and its currency, once. */
function SetUp({ base, name, canEdit, onDone }) {
  const [form, setForm] = useState(false);
  return (
    <Panel title="Set up your store">
      <p className="muted">
        Keep the products you sell here: names, pictures, prices and stock. Once the store is on, your site shows them and buyers pay on
        your own Stripe account.
      </p>
      {canEdit ? (
        <Btn primary onClick={() => setForm(true)}>
          Create the store
        </Btn>
      ) : (
        <p className="muted">An admin of this product sets the store up. Ask them to open this page.</p>
      )}
      {form && (
        <FormModal
          title="Set up your store"
          yes="Create the store"
          start={{ name, currency: 'EUR' }}
          fields={[
            {
              key: 'name',
              label: 'Store name',
              required: true,
              max: 120,
              hint: "What buyers will see. Leave it as the product's name if that is the shop.",
            },
            {
              key: 'currency',
              label: 'Currency',
              type: 'select',
              options: CURRENCIES.map(([id, label]) => ({ id, label })),
              hint: 'Every price is in this currency. It can change until the first product is added.',
            },
          ]}
          onClose={() => setForm(false)}
          onSave={async (v) => {
            await api.put(`${base}/shop`, { name: v.name, currency: v.currency });
            onDone();
          }}
        />
      )}
    </Panel>
  );
}

/** Whether the store is on, and what is added at checkout. */
function Checkout({ base, shop, name, canEdit, onChanged }) {
  const [form, setForm] = useState(false);
  const { act, asking, busy } = useDo(onChanged);
  const on = shop.enabled === true;
  return (
    <>
      {asking}
      <Panel title="The store">
        <Toggle
          checked={on}
          disabled={!canEdit || busy}
          label={on ? 'The store is on' : 'The store is off'}
          hint={
            on
              ? `${shop.name || name} sells in ${shop.currency}. Buyers see the products for sale on your site and pay on your own Stripe account.`
              : 'Turn it on when the products are ready. Until then buyers see nothing.'
          }
          onChange={(next) => act(() => api.put(`${base}/shop`, { enabled: next }), next ? 'The store is on.' : 'The store is off.')}
        />
      </Panel>
      <Panel
        title="Checkout"
        hint={`Buyers pay on your own Stripe account. Each product has its price; these two are added at checkout. ${checkoutLine(shop, fmt.money)}.`}
        actions={
          canEdit ? (
            <Btn icon="pencil" onClick={() => setForm(true)}>
              Change checkout settings
            </Btn>
          ) : null
        }
      >
        <Facts
          items={[
            ['Store name', shop.name || name],
            ['Currency', shop.currency],
            ['Tax added at checkout', `${Number(shop.tax_percent || 0)}%`],
            ['Shipping per order', fmt.money(shop.shipping_cents || 0, shop.currency)],
          ]}
        />
        {!canEdit && <p className="muted">Only an admin of this product changes these.</p>}
      </Panel>
      {form && (
        <FormModal
          title="Checkout settings"
          yes="Save checkout settings"
          start={{
            name: shop.name || '',
            tax: String(Number(shop.tax_percent || 0)),
            shipping: ((shop.shipping_cents || 0) / 100).toFixed(2),
          }}
          fields={[
            { key: 'name', label: 'Store name', max: 120, hint: 'What buyers will see.' },
            {
              key: 'tax',
              label: 'Tax added at checkout (%)',
              hint: '0 if your prices already include tax. Applied to the goods and the shipping.',
            },
            {
              key: 'shipping',
              label: `Shipping per order (${shop.currency})`,
              hint: 'One flat amount for the whole order. 0 is free shipping.',
            },
          ]}
          onClose={() => setForm(false)}
          onSave={async (v) => {
            const out = checkoutBody({ tax: v.tax, shipping: v.shipping });
            if (out.error) throw new Error(out.error);
            await api.put(`${base}/shop`, { ...out.body, name: v.name || null });
            onChanged();
          }}
        />
      )}
    </>
  );
}

function Store({ app }) {
  const base = `/customer-apps/${seg(app)}/store`;
  const { product } = useOrkosi();
  const home = useLoad(() => api.get(base), [base]);
  const [tab, setTab] = useTab(TABS, 'products');
  const again = () => home.reload(true);
  const store = itemOf(home.data);
  const canEdit = store?.role === 'admin';
  const name = store?.product_name || product?.name || 'Your store';
  return (
    <Page hint={store?.shop ? countsLine(store.counts) : undefined}>
      <Load state={home}>
        {() =>
          store.available === false ? (
            <Panel>
              <Empty icon="store" title={OFF_TITLE}>
                {OFF_WORDS}
              </Empty>
            </Panel>
          ) : !store.shop ? (
            <SetUp base={base} name={name} canEdit={canEdit} onDone={again} />
          ) : (
            <>
              <Tabs items={TABS} value={tab} onChange={setTab} />
              {tab === 'products' && <Products base={base} shop={store.shop} canEdit={canEdit} onChanged={again} />}
              {tab === 'orders' && <Orders base={base} canEdit={canEdit} />}
              {tab === 'checkout' && <Checkout base={base} shop={store.shop} name={name} canEdit={canEdit} onChanged={again} />}
            </>
          )
        }
      </Load>
    </Page>
  );
}

export default withApp(Store);
