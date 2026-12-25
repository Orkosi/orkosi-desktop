import { useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Field, Load, Out, Page, Panel, Table, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { webPathOf } from '../../nav.js';

const path = '/creative/canvas/boards';
export default function Canvas() {
  const { origin, page, product } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [name, set] = useState('');
  const [board, edit] = useState(null);
  const state = useLoad(() => api.get(path, { product_slug: product.slug }).then(listOf), [product.slug]);
  const web = origin + webPathOf(page, product);
  const reset = () => {
    set('');
    edit(null);
  };
  async function save() {
    const title = name.trim();
    const answer = await run(
      () =>
        board
          ? api.put(path + '/' + seg(board.id), { name: title, revision: board.revision })
          : api.post(path, { product_slug: product.slug, app_id: product.appId, name: title }),
      board ? 'Board renamed.' : 'Board created.',
    );
    if (answer) {
      reset();
      await state.reload();
    }
  }
  async function rename(row) {
    const data = await run(() => api.get(path + '/' + seg(row.id)).then(itemOf));
    if (data) {
      set(data.name);
      edit(data);
    }
  }
  async function remove(row) {
    if (
      !(await confirm({
        title: 'Delete this board?',
        body: 'All the items on “' + row.name + '” will be deleted from every device.',
        yes: 'Delete board',
        danger: true,
      }))
    )
      return;
    if (await run(() => api.del(path + '/' + seg(row.id)), 'Board deleted.')) {
      if (board?.id === row.id) reset();
      await state.reload();
    }
  }
  return (
    <Page hint="Manage this product’s boards here. Open a board on the web to draw, edit images or work with the assistant.">
      {asking}
      <Panel title={board ? 'Rename a board' : 'New board'}>
        <div className="ok-stack">
          <Field label="Board name">
            <input className="input" value={name} onChange={(e) => set(e.target.value)} />
          </Field>
          <div className="row">
            <button className="btn btn-primary" onClick={save} disabled={busy || !name.trim()}>
              {board ? 'Save name' : 'Create board'}
            </button>
            {board && (
              <button className="btn btn-ghost" onClick={reset}>
                Cancel
              </button>
            )}
          </div>
        </div>
      </Panel>
      <Panel
        title="Boards"
        actions={
          <button className="btn btn-sm" onClick={() => state.reload()}>
            Refresh
          </button>
        }
      >
        <Load state={state}>
          {(rows) => (
            <Table
              rows={rows}
              empty="Create the first board for this product."
              cols={[
                { key: 'name', label: 'Name', render: (r) => (product.appId ? <Out href={web + '/' + seg(r.id)}>{r.name}</Out> : r.name) },
                { key: 'items', label: 'Items' },
                { key: 'updated_at', label: 'Edited', render: (r) => fmt.date(r.updated_at) },
                {
                  key: 'actions',
                  label: 'Actions',
                  render: (r) => (
                    <div className="row">
                      <button className="btn btn-sm" disabled={busy} onClick={() => rename(r)}>
                        Rename
                      </button>
                      <button className="btn btn-sm" disabled={busy} onClick={() => remove(r)}>
                        Delete
                      </button>
                    </div>
                  ),
                },
              ]}
            />
          )}
        </Load>
      </Panel>
    </Page>
  );
}
