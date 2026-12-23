/**
 * _delete-product.jsx — deleting the chosen product: what goes with it, in seven days (it can be restored until
 * then) or now, and the products waiting to be deleted.
 * Routes: GET /products/deletions/pending, GET and POST /products/:slug/deletion, POST /products/:slug/deletion/now,
 * POST /products/:slug/deletion/restore.
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Field, Load, Modal, Panel, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Setting, TypeToConfirm } from './_parts.jsx';
import { clientWords, touchWords } from './_touch-words.js';

export function DeleteProduct() {
  const { product, toast, reloadProducts } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(null); // a waiting product to delete at once: { slug, name }
  const pending = useLoad(() => api.get('/products/deletions/pending'), []);
  const info = useLoad(() => api.get(`/products/${seg(product.slug)}/deletion`).then(itemOf), [product?.slug], { skip: !product });
  const read = () => {
    pending.reload(true);
    if (product) info.reload(true);
    reloadProducts();
  };
  const later = async (typed) => {
    setOpen(false);
    const yes = await confirm({
      title: `Delete ${product.name} in 7 days?`,
      body: 'Work on it stops now. You can restore it from this page until the day it is deleted.',
      yes: 'Delete in 7 days',
      danger: true,
    });
    if (!yes) return;
    const out = itemOf(await run(() => api.post(`/products/${seg(product.slug)}/deletion`, { confirm_name: typed })));
    if (!out) return;
    toast(`${product.name} will be deleted on ${fmt.time(out.purge_at)}. Restore it any time before.`, 'ok');
    read();
  };
  const atOnce = async ({ slug, name }) => {
    setOpen(false);
    setNow(null);
    const yes = await confirm({
      title: `Delete ${name} now?`,
      body: "The site goes offline right away and its data, your clients' accounts and its files are deleted. It cannot be restored.",
      yes: 'Delete now',
      danger: true,
    });
    if (!yes) return;
    if (
      (await run(
        () => api.post(`/products/${seg(slug)}/deletion/now`, { confirm_name: name }).then(() => true),
        `${name} is being deleted now. It leaves your products in a minute.`,
      )) !== undefined
    )
      read();
  };
  const restore = async (row) => {
    const out = await run(
      () => api.post(`/products/${seg(row.product_slug)}/deletion/restore`, {}).then(() => true),
      `${row.product_name} is restored. Nothing was removed.`,
    );
    if (out !== undefined) read();
  };
  const waiting = listOf(pending.data);
  const scheduled = Boolean(info.data?.request) || waiting.some((r) => r.product_slug === product?.slug);
  const refused = info.data && !info.data.can_delete;
  return (
    <Panel title="Delete a product">
      {asking}
      {waiting.map((row) => (
        <Setting
          key={row.id}
          label={`${row.product_name} is waiting to be deleted`}
          hint={`On ${fmt.time(row.purge_at)}. Until then nothing is removed.`}
        >
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => restore(row)}>
            Restore
          </button>
          <button
            type="button"
            className="btn btn-sm btn-danger"
            disabled={busy}
            onClick={() => setNow({ slug: row.product_slug, name: row.product_name })}
          >
            Delete now
          </button>
        </Setting>
      ))}
      {!product && <p className="muted">Choose a product at the left to delete it.</p>}
      {product && !scheduled && (
        <Setting
          label={`Delete ${product.name}`}
          hint={
            refused
              ? 'Only an owner of the workspace can delete a product.'
              : info.error
                ? info.error.message
                : "Takes the site offline and deletes its data, your clients' accounts and its files. Nothing is deleted for 7 days: until then you can restore it here."
          }
        >
          <button type="button" className="btn btn-sm btn-danger" disabled={busy || !info.data?.can_delete} onClick={() => setOpen(true)}>
            Delete {product.name}
          </button>
        </Setting>
      )}
      {open && (
        <AskProduct
          product={product}
          info={info}
          busy={busy}
          onLater={later}
          onNow={() => atOnce(product)}
          onClose={() => setOpen(false)}
        />
      )}
      {now && (
        <TypeToConfirm
          title={`Delete ${now.name} now`}
          words={now.name}
          yes="Continue"
          busy={busy}
          onYes={() => atOnce(now)}
          onClose={() => setNow(null)}
        >
          <p>There is no 7-day wait and it cannot be restored.</p>
        </TypeToConfirm>
      )}
    </Panel>
  );
}

function AskProduct({ product, info, busy, onLater, onNow, onClose }) {
  const [typed, setTyped] = useState('');
  const same = typed.trim() === product.name.trim();
  return (
    <Modal
      title={`Delete ${product.name}`}
      wide
      busy={busy}
      onSubmit={() => onLater(typed.trim())}
      onClose={onClose}
      footer={
        <div className="row end">
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-danger" disabled={!same || busy} onClick={onNow}>
            Delete now
          </button>
          <button type="submit" className="btn btn-danger" disabled={!same || busy}>
            Delete in 7 days
          </button>
        </div>
      }
    >
      <Load state={info}>
        {({ touch }) => (
          <>
            <p>
              Nothing is deleted before {touch?.purge_at_if_now ? fmt.time(touch.purge_at_if_now) : 'day 7'}. Until then your site stays
              online, work on it is paused, and you can restore it. Delete now has no such wait and cannot be undone.
            </p>
            <ul className="st-list st-touch">
              {[
                ...(touch?.items || []).map((i) => ({
                  key: i.kind,
                  title: touchWords(i)[0],
                  detail: i.error ? 'This could not be counted just now.' : touchWords(i)[1],
                  keep: i.keep,
                })),
                ...clientWords(touch?.owner),
              ].map((line) => (
                <li key={line.key || line.title}>
                  <div className="st-words">
                    <span>{line.title}</span>
                    {line.detail && <span className="muted">{line.detail}</span>}
                  </div>
                  {line.keep && <Badge>Kept</Badge>}
                </li>
              ))}
            </ul>
          </>
        )}
      </Load>
      <Field label={`Type "${product.name}" to confirm`}>
        <input className="input" value={typed} placeholder={product.name} autoComplete="off" onChange={(e) => setTyped(e.target.value)} />
      </Field>
    </Modal>
  );
}
