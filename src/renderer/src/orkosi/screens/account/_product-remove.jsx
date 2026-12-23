/**
 * _product-remove.jsx — removing a product: what goes and what is kept, the name typed to be sure, then in 7 days
 * (it can be kept until then) or at once. Only the owner of the workspace can.
 *
 *   GET  /api/products/:slug/deletion         { data: { product, touch: { items: [{ kind, label, keep, count, items }], purge_at_if_now }, can_delete } }
 *   POST /api/products/:slug/deletion         { confirm_name }  in 7 days
 *   POST /api/products/:slug/deletion/now     { confirm_name }  at once
 */
import { useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { Field, Load, Modal, useAct, useLoad } from '../../kit.jsx';

export function RemoveProduct({ product, onClose, onDone }) {
  const { run, busy } = useAct();
  const [typed, setTyped] = useState('');
  const [now, setNow] = useState(false);
  const read = useLoad(async () => itemOf(await api.get(`/products/${seg(product.slug)}/deletion`)), [product.slug]);
  const name = read.data?.product?.name || product.name;
  const items = read.data?.touch?.items || [];
  const shown = items.filter((i) => i.count > 0);
  const path = `/products/${seg(product.slug)}/deletion`;
  const send = async () => {
    const said = now ? `${name} is being deleted.` : `${name} will be deleted in 7 days. You can keep it until then.`;
    if (await run(() => api.post(now ? `${path}/now` : path, { confirm_name: typed.trim() }), said)) onDone();
  };
  return (
    <Modal
      title={`Remove ${name}`}
      onClose={onClose}
      onSubmit={send}
      yes={now ? 'Delete now' : 'Delete in 7 days'}
      danger
      busy={busy}
      disabled={!read.data?.can_delete || typed.trim() !== name}
    >
      <Load state={read}>
        {(d) =>
          d.can_delete ? (
            <>
              <p>
                {now
                  ? 'Everything below that is not kept is deleted at once. It cannot be brought back.'
                  : 'Nothing is deleted for 7 days: the site stays online, work on it is paused, and you can restore it here until then.'}
              </p>
              <ul className="ac-list">
                {shown.map((i) => (
                  <li key={i.kind}>
                    {i.label} <span className="muted">{i.keep ? '(kept)' : '(deleted)'}</span>
                  </li>
                ))}
              </ul>
              <label className="ac-check">
                <input type="checkbox" checked={now} onChange={(e) => setNow(e.target.checked)} />
                <span>Do not wait 7 days: delete it now</span>
              </label>
              <Field label="Type the product name to confirm" hint={name}>
                <input
                  className="input"
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  aria-label="Type the product name to confirm"
                />
              </Field>
            </>
          ) : (
            <p>Only the product owner can delete it.</p>
          )
        }
      </Load>
    </Modal>
  );
}
