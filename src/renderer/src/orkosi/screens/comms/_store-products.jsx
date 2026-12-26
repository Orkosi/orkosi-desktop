/**
 * _store-products.jsx: the catalogue of the store: each product with its pictures, price, stock and whether it is
 * for sale; one added, changed, hidden, put for sale or deleted; pictures sent one at a time, inside the request.
 * Routes (`/customer-apps/:app/store`): GET/POST /products, PATCH/DELETE /products/:id, POST /products/:id/images
 * { data_base64 }.
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Panel, Picture, SearchBox, Table, fmt, useLoad } from '../../kit.jsx';
import { Bin, Btn, FileButton, FormModal, Pick, Two, useDo } from './_parts.jsx';
import { bytesOf } from './_book-services.jsx';
import { errorWords, pictureWords, productBadge, stockWords } from './store-model.js';

const ACCEPT = 'image/png,image/jpeg,image/webp';
const MAX_BYTES = 4 * 1024 * 1024;
/** A chosen file shown before it is sent: one address per file, made once. */
const previews = new WeakMap();
const previewOf = (file) => {
  if (!previews.has(file)) previews.set(file, URL.createObjectURL(file));
  return previews.get(file);
};

/** The pictures of a product in its form: the ones it has, each with its remove, and the ones chosen to send. */
function Pictures({ kept, onKept, pending, onPending }) {
  const room = 12 - kept.length - pending.length;
  const [refused, setRefused] = useState('');
  const choose = (files) => {
    const fine = [];
    for (const f of files) {
      if (!/^image\/(png|jpeg|webp)$/.test(f.type)) return setRefused('Use a PNG, JPEG or WebP picture.');
      if (!f.size) return setRefused('The file is empty.');
      if (f.size > MAX_BYTES) return setRefused('The picture must be under 4 MB.');
      fine.push(f);
    }
    if (fine.length > room) return setRefused('A product shows 12 pictures at most.');
    setRefused('');
    onPending([...pending, ...fine]);
  };
  return (
    <div className="ok-field">
      <span className="ok-field-label">Pictures (optional)</span>
      {(kept.length > 0 || pending.length > 0) && (
        <div className="st-pictures">
          {kept.map((img, i) => (
            <span key={img.url} className="st-picture">
              <Picture src={img.url} size={56} alt={img.alt || `Picture ${i + 1}`} />
              <button
                type="button"
                className="icon-btn"
                aria-label={`Remove picture ${i + 1}`}
                title={`Remove picture ${i + 1}`}
                onClick={() => onKept(kept.filter((k) => k !== img))}
              >
                <Icon name="x" size={12} />
              </button>
            </span>
          ))}
          {pending.map((f, i) => (
            <span key={`${f.name}-${i}`} className="st-picture">
              <Picture src={previewOf(f)} size={56} alt={f.name} />
              <button
                type="button"
                className="icon-btn"
                aria-label={`Do not send ${f.name}`}
                title={`Do not send ${f.name}`}
                onClick={() => onPending(pending.filter((p) => p !== f))}
              >
                <Icon name="x" size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
      <FileButton
        icon="image"
        label={kept.length + pending.length ? 'Add a picture' : 'Choose pictures'}
        accept={ACCEPT}
        multiple
        disabled={room <= 0}
        onFiles={choose}
      />
      {pending.length > 0 && (
        <p className="st-pending muted">
          {pending.length === 1 ? '1 picture is sent when you save.' : `${pending.length} pictures are sent when you save.`}
        </p>
      )}
      <span className={refused ? 'ok-field-error' : 'muted'}>
        {refused || 'PNG, JPEG or WebP, up to 4 MB each, 12 at most. The first one is the main picture.'}
      </span>
    </div>
  );
}

/** The form of a product, new or changed; the pictures chosen are sent after it is saved, one at a time. */
function ProductForm({ base, shop, product, onClose, onSaved }) {
  const { toast } = useOrkosi();
  const [kept, setKept] = useState(product.images || []);
  const [pending, setPending] = useState([]);
  const editing = Boolean(product.id);
  const start = {
    name: product.name || '',
    price_cents: product.price_cents ?? '',
    description: product.description || '',
    limited: product.stock !== null && product.stock !== undefined,
    stock: product.stock ?? '',
    for_sale: product.status === 'active',
  };
  return (
    <FormModal
      title={editing ? 'Edit product' : 'New product'}
      hint="What you sell, what it costs and how many you have."
      yes={editing ? 'Save' : 'Add product'}
      wide
      start={start}
      fields={(v) => [
        { key: 'name', label: 'Name', required: true, max: 160, placeholder: 'Blue ceramic mug' },
        {
          key: 'price_cents',
          label: `Price (${shop.currency})`,
          type: 'money',
          min: 0,
          required: true,
          placeholder: '12.50',
          hint: '0 is allowed for something given away.',
        },
        {
          key: 'description',
          label: 'Description (optional)',
          type: 'area',
          rows: 3,
          max: 5000,
          hint: 'What a buyer should know: size, material, what is included.',
        },
        {
          key: 'limited',
          label: 'Limited',
          type: 'toggle',
          hint: v.limited ? 'How many you have to sell.' : 'Unlimited: nothing runs out.',
        },
        v.limited && { key: 'stock', label: 'Stock', type: 'number', min: 0, max: 100000000, placeholder: '10', required: true },
        { key: 'for_sale', label: 'For sale', type: 'toggle', hint: 'Off keeps the product hidden from buyers once the storefront opens.' },
      ]}
      onClose={onClose}
      onSave={async (v) => {
        if (!String(v.name || '').trim()) throw new Error('Give the product a name.');
        if (v.price_cents === null || v.price_cents < 0) throw new Error('Write a price such as 12 or 12,50 (0 is allowed).');
        if (v.limited && (!Number.isInteger(v.stock) || v.stock < 0)) throw new Error('Write how many you have, as a whole number.');
        const body = {
          name: v.name,
          price_cents: v.price_cents,
          description: v.description,
          stock: v.limited ? v.stock : null,
          status: v.for_sale ? 'active' : 'hidden',
        };
        if (editing && kept.length !== (product.images || []).length) body.images = kept.map((k) => ({ url: k.url, alt: k.alt ?? null }));
        let saved;
        try {
          saved = itemOf(editing ? await api.patch(`${base}/products/${seg(product.id)}`, body) : await api.post(`${base}/products`, body));
        } catch (err) {
          throw new Error(errorWords(err), { cause: err });
        }
        const sent = [];
        for (const file of pending) {
          try {
            await api.post(`${base}/products/${seg(saved.id)}/images`, { data_base64: await bytesOf(file), alt: null });
            sent.push(file);
          } catch (err) {
            // (the product is saved; what was not sent stays chosen, the next Save sends only that)
            setPending(pending.filter((p) => !sent.includes(p)));
            onSaved(saved, true);
            throw new Error(`The product is saved, but not every picture. ${errorWords(err)}`, { cause: err });
          }
        }
        toast(editing ? `${saved.name} was saved` : `${saved.name} was added`, 'ok');
        onSaved(saved);
      }}
    >
      {() => <Pictures kept={kept} onKept={setKept} pending={pending} onPending={setPending} />}
    </FormModal>
  );
}

export function Products({ base, shop, canEdit, onChanged }) {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const list = useLoad(
    () => api.get(`${base}/products`, { limit: 200, offset: 0, ...(status ? { status } : {}), ...(q ? { q } : {}) }),
    [base, status, q],
  );
  const [form, setForm] = useState(null);
  const again = () => {
    list.reload(true);
    onChanged();
  };
  const { act, asking, busy } = useDo(again);
  const money = (cents) => fmt.money(cents, shop.currency);
  const newButton = canEdit ? (
    <Btn primary icon="plus" onClick={() => setForm({})}>
      New product
    </Btn>
  ) : null;
  const flip = (p) =>
    act(
      () =>
        api
          .patch(`${base}/products/${seg(p.id)}`, { status: p.status === 'active' ? 'hidden' : 'active' })
          .catch((err) => Promise.reject(new Error(errorWords(err)))),
      p.status === 'active' ? `${p.name} is hidden` : `${p.name} is for sale`,
    );
  return (
    <Panel
      flush
      title="Products"
      actions={
        <span className="cm-actions">
          <SearchBox value={q} onChange={setQ} placeholder="Search the products" />
          <Pick
            label="Show"
            value={status}
            onChange={setStatus}
            options={[
              { id: '', label: 'All products' },
              { id: 'active', label: 'For sale' },
              { id: 'hidden', label: 'Hidden' },
            ]}
          />
          {newButton}
        </span>
      }
    >
      {asking}
      <Load
        state={list}
        isEmpty={(b) => !listOf(b).length}
        empty={
          q || status ? (
            <Empty icon="store" title="Nothing matches">
              Clear the search or the filter to see every product.
            </Empty>
          ) : (
            <Empty icon="store" title="No products yet" action={newButton}>
              Add what you sell: its name, a picture, the price and how many you have.
            </Empty>
          )
        }
      >
        {(body) => (
          <Table
            label="Products"
            rows={listOf(body)}
            cols={[
              {
                key: 'name',
                label: 'Product',
                render: (p) => (
                  <span className="cm-line">
                    <Picture src={p.images?.[0]?.url} size={32} alt="" fallback={<Icon name="image" />} />
                    <Two title={p.name} sub={p.description} />
                  </span>
                ),
              },
              { key: 'price', label: 'Price', align: 'right', render: (p) => money(p.price_cents) },
              { key: 'stock', label: 'Stock', align: 'right', render: (p) => stockWords(p.stock) },
              { key: 'pictures', label: 'Pictures', render: (p) => pictureWords(p.images?.length || 0) },
              {
                key: 'state',
                label: 'State',
                render: (p) => {
                  const badge = productBadge(p);
                  return (
                    <Badge tone={badge.tone} status={p.status}>
                      {badge.label}
                    </Badge>
                  );
                },
              },
              canEdit && {
                key: 'do',
                label: '',
                align: 'right',
                render: (p) => (
                  <span className="cm-actions">
                    <Btn onClick={() => setForm(p)} aria-label={`Edit ${p.name}`}>
                      Edit
                    </Btn>
                    <Btn
                      onClick={() => flip(p)}
                      disabled={busy}
                      aria-label={p.status === 'active' ? `Hide ${p.name}` : `Put ${p.name} for sale`}
                    >
                      {p.status === 'active' ? 'Hide' : 'Put for sale'}
                    </Btn>
                    <Bin
                      label={`Delete ${p.name}`}
                      disabled={busy}
                      onClick={() =>
                        act(() => api.del(`${base}/products/${seg(p.id)}`), `${p.name} was deleted`, {
                          title: `Delete ${p.name}?`,
                          body: 'The product and its pictures leave the store. This cannot be undone.',
                          yes: 'Delete',
                          danger: true,
                        })
                      }
                    />
                  </span>
                ),
              },
            ].filter(Boolean)}
          />
        )}
      </Load>
      {form && (
        <ProductForm
          base={base}
          shop={shop}
          product={form}
          onClose={() => setForm(null)}
          onSaved={(saved, keepOpen) => {
            again();
            if (keepOpen) setForm(saved);
          }}
        />
      )}
    </Panel>
  );
}
