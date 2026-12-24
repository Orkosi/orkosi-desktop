/**
 * Settings › Products & brands — every product of the workspace under its brand: open one, start a new one, rename
 * it, remove it, and bring back one that waits to be deleted.
 *
 *   GET   /api/brands                              { data: [{ id, name, logo_url, design_tokens, products: [{ slug, name, product_type, … }] }] }
 *   GET   /api/product-types                       the names of the kinds of product
 *   GET   /api/products/deletions/pending          { data: [{ product_slug, product_name, purge_at }] }
 *   POST  /api/products/:slug/deletion/restore     keeps a product that was to be deleted
 *   PATCH /api/customer-apps/:appId/settings       { name }
 *   (starting one: _product-new.jsx; removing one: _product-remove.jsx)
 */
import { useEffect, useState } from 'react';
import { api, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Field, Icon, Load, Modal, Page, Panel, Picture, Stats, fmt, useAct, useLoad } from '../../kit.jsx';
import { Lines, Note, countOf } from './_parts.jsx';
import { NewProduct } from './_product-new.jsx';
import { RemoveProduct } from './_product-remove.jsx';
import { productState } from './_products.js';
import { brandMonthlyUsd, priceLine, productTiles } from './r2-acct-account.js';
import { NextProductWords } from './r2-acct-account.jsx';
import { usd } from '../billing/_words.js';

export default function Products() {
  const { params, products, product, role, go, setProduct, reloadProducts, toast } = useOrkosi();
  const { run, busy } = useAct();
  const manages = role === 'owner' || role === 'admin';
  // opened to start a product (the menu of the product at the top of the bar, the first steps): the form at once,
  // for the people who may start one; the others are told who may
  const wanted = params.new ? (params.new === 'site' ? 'site' : 'choose') : null;
  const [making, setMaking] = useState(manages ? wanted : null);
  useEffect(() => {
    if (!wanted) return;
    if (manages) setMaking(wanted);
    else if (role) toast('An owner or an admin of the workspace starts a product.');
  }, [wanted, manages, role, toast]);
  const [renaming, setRenaming] = useState(null);
  const [removing, setRemoving] = useState(null);
  const brands = useLoad(() => api.get('/brands'), []);
  const kinds = useLoad(() => api.get('/product-types'), []);
  const leaving = useLoad(() => api.get('/products/deletions/pending'), []);
  const again = async () => {
    await reloadProducts();
    brands.reload(true);
    leaving.reload(true);
  };
  if (making)
    return (
      <NewProduct
        start={making}
        kinds={listOf(kinds.data)}
        brands={listOf(brands.data)}
        onBack={() => {
          setMaking(null);
          again();
        }}
      />
    );
  const kindName = (slug) => listOf(kinds.data).find((k) => k.slug === slug)?.name || fmt.words(slug);
  const open = (slug) => {
    setProduct(slug);
    go('dashboard');
  };
  const restore = async (row) => {
    if (await run(() => api.post(`/products/${seg(row.product_slug)}/deletion/restore`), `${row.product_name} is kept.`)) again();
  };
  const goes = new Set(listOf(leaving.data).map((r) => r.product_slug));
  const lineOf = (p, own) => {
    const [word, tone] = productState(p);
    return {
      id: p.slug || p.customer_app_id,
      lead: <Picture src={own?.logo_path || own?.favicon_path} size={28} fit="contain" fallback={<Icon name="box" size={14} />} />,
      title: p.name || p.slug,
      onOpen: own ? () => open(p.slug) : undefined,
      sub: [p.product_type && kindName(p.product_type), priceLine(p, usd), own?.tagline].filter(Boolean).join(' · '),
      right: (
        <>
          {product?.slug === p.slug && <Badge tone="info">In front</Badge>}
          <Badge tone={goes.has(p.slug) ? 'bad' : tone}>{goes.has(p.slug) ? 'To be deleted' : word}</Badge>
        </>
      ),
      actions: (
        <>
          {own && (
            <button type="button" className="btn btn-sm" onClick={() => open(p.slug)}>
              Open
            </button>
          )}
          {manages && p.app_id && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setRenaming(p)}>
              Rename
            </button>
          )}
          {role === 'owner' && own && !goes.has(p.slug) && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setRemoving(p)}>
              Remove
            </button>
          )}
        </>
      ),
    };
  };
  const find = (slug) => products.find((p) => p.slug === slug);
  const inBrand = new Set(listOf(brands.data).flatMap((b) => (b.products || []).map((p) => p.slug)));
  const loose = products.filter((p) => !inBrand.has(p.slug));
  return (
    <Page
      hint="Every product and brand of this workspace. A product opened here is the one the other pages are about."
      actions={
        manages && (
          <button type="button" className="btn btn-primary" onClick={() => setMaking('choose')}>
            <Icon name="plus" /> New product
          </button>
        )
      }
    >
      {listOf(leaving.data).map((row) => (
        <Note
          key={row.id}
          tone="warn"
          title={`${row.product_name} will be deleted on ${fmt.time(row.purge_at)}`}
          action={
            role === 'owner' && (
              <button type="button" className="btn btn-sm" onClick={() => restore(row)} disabled={busy}>
                Keep it
              </button>
            )
          }
        >
          Until then its site stays online and work on it is paused.
        </Note>
      ))}
      <Load
        state={brands}
        isEmpty={(b) => !listOf(b).length && !loose.length}
        empty={
          <Empty icon="box" title="No product yet">
            Say in one sentence what you want, or bring a website you already have.
          </Empty>
        }
      >
        {(body) => {
          const tiles = productTiles(listOf(body), loose);
          return (
            <>
              <Stats
                items={[
                  { label: 'Brands', value: fmt.num(tiles.brands) },
                  { label: 'Products', value: fmt.num(tiles.products), hint: 'each on its own plan' },
                  tiles.monthlyUsd === null
                    ? { label: 'Monthly cost', value: '—', hint: 'No product carries a price yet' }
                    : { label: 'Monthly cost', value: usd(Math.round(tiles.monthlyUsd * 100)), hint: 'per month, every product together' },
                ]}
              />
              {listOf(body).map((b) => (
                <Panel
                  key={b.id}
                  title={b.name}
                  hint={[
                    b.description,
                    countOf((b.products || []).length, 'product'),
                    brandMonthlyUsd(b) === null ? null : `${usd(Math.round(brandMonthlyUsd(b) * 100))} a month`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  actions={<Look brand={b} />}
                  flush
                >
                  <Lines
                    label={b.name}
                    items={(b.products || []).map((p) => lineOf(p, find(p.slug)))}
                    empty="No product under this brand yet."
                  />
                </Panel>
              ))}
              {loose.length > 0 && (
                <Panel title={inBrand.size ? 'Other products' : 'Products'} flush>
                  <Lines label="Other products" items={loose.map((p) => lineOf(p, p))} />
                </Panel>
              )}
              {manages && <NextProductWords />}
            </>
          );
        }}
      </Load>
      {renaming && (
        <Rename
          product={renaming}
          onClose={() => setRenaming(null)}
          onDone={() => {
            setRenaming(null);
            again();
          }}
        />
      )}
      {removing && (
        <RemoveProduct
          product={removing}
          onClose={() => setRemoving(null)}
          onDone={() => {
            setRemoving(null);
            again();
          }}
        />
      )}
    </Page>
  );
}

/** A brand's logo and colours, small. */
function Look({ brand }) {
  const c = brand.design_tokens?.colors || {};
  const colours = [...new Set([c.primary, c.accent, c.background, c.text].filter(Boolean))];
  return (
    <span className="ac-bar">
      {brand.logo_url && <Picture src={brand.logo_url} size={24} fit="contain" />}
      <span className="ac-swatches">
        {/* (the brand's own colours: computed values, not the app's) */}
        {colours.map((hex) => (
          <span key={hex} className="ac-swatch" style={{ background: hex }} title={hex} />
        ))}
      </span>
    </span>
  );
}

function Rename({ product, onClose, onDone }) {
  const { run, busy } = useAct();
  const [name, setName] = useState(product.name || '');
  const save = async () => {
    if (await run(() => api.patch(`/customer-apps/${product.app_id}/settings`, { name: name.trim() }), 'The new name is saved.')) onDone();
  };
  return (
    <Modal
      title={`Rename ${product.name}`}
      hint="The name you see in Orkosi. Your site, its address and its logo stay as they are."
      onClose={onClose}
      onSubmit={save}
      busy={busy}
      disabled={!name.trim() || name.trim() === product.name}
    >
      <Field label="Name">
        <input className="input" autoFocus maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
    </Modal>
  );
}
