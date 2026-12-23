/**
 * Creative › Design canvas — the boards of the product: a new one, renaming, deleting, and a board opened as a picture
 * with everything on it (_board.jsx). Moving and drawing things on a board is done in the browser.
 *
 *   GET    /api/creative/canvas/boards?product_slug=     the boards, newest first, with a cover picture
 *   POST   /api/creative/canvas/boards                   { product_slug, app_id, name }
 *   PUT    /api/creative/canvas/boards/:id               { name, revision } renames one
 *   DELETE /api/creative/canvas/boards/:id
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Empty, Field, Icon, Load, Modal, Page, Picture, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Board } from './_board.jsx';

export default function Canvas() {
  const { product, params } = useOrkosi();
  const [open, setOpen] = useState(params.board || null);
  const [naming, setNaming] = useState(null); // a board to rename, or {} for a new one
  const [confirm, asking] = useConfirm();
  const { run } = useAct();
  const boards = useLoad(() => api.get('/creative/canvas/boards', { product_slug: product.slug }), [product.slug]);

  const remove = async (board) => {
    const yes = await confirm({
      title: `Delete ${board.name}?`,
      body: 'The board and its conversation go away for good. The pictures and clips you kept stay in your media.',
      yes: 'Delete the board',
      danger: true,
    });
    if (!yes) return;
    if (await run(() => api.del(`/creative/canvas/boards/${seg(board.id)}`), 'Deleted.')) {
      setOpen(null);
      boards.reload(true);
    }
  };
  const namingBox = naming && (
    <Naming
      board={naming}
      appId={product.appId}
      onClose={() => setNaming(null)}
      onSaved={(board) => {
        const fresh = !naming.id;
        setNaming(null);
        boards.reload(true);
        if (fresh) setOpen(board.id);
      }}
    />
  );
  if (open)
    return (
      <>
        {asking}
        {namingBox}
        <Board
          id={open}
          changed={naming === null}
          onBack={() => {
            setOpen(null);
            boards.reload(true);
          }}
          onRename={setNaming}
          onDelete={remove}
        />
      </>
    );
  const fresh = (
    <button type="button" className="btn btn-primary" onClick={() => setNaming({})}>
      <Icon name="plus" /> New board
    </button>
  );
  return (
    <Page
      hint="Boards of pictures, clips and words in your brand. Open one to see it, keep its files or give a picture a quick touch."
      actions={fresh}
    >
      {asking}
      {namingBox}
      <Load
        state={boards}
        isEmpty={(b) => !listOf(b).length}
        empty={
          <Empty icon="layout-grid" title="No board yet" action={fresh}>
            A board is a white surface where you put pictures, clips and words side by side and shape an ad out of them.
          </Empty>
        }
      >
        {(b) => (
          <div className="cr-grid" role="list" aria-label="Boards">
            {listOf(b).map((board) => (
              <div key={board.id} role="listitem">
                <button type="button" className="cr-tile" onClick={() => setOpen(board.id)}>
                  <Picture src={board.cover_url} className="cr-tile-picture" fallback={<Icon name="layout-grid" size={20} />} />
                  <span className="cr-tile-words">
                    <span className="cr-tile-title">{board.name}</span>
                    <span className="muted">
                      {board.items === 1 ? '1 thing on it' : `${fmt.num(board.items)} things on it`} · {fmt.ago(board.updated_at)}
                    </span>
                  </span>
                </button>
              </div>
            ))}
          </div>
        )}
      </Load>
    </Page>
  );
}

function Naming({ board, appId, onClose, onSaved }) {
  const { product } = useOrkosi();
  const { run, busy } = useAct();
  const [name, setName] = useState(board.name || '');
  const save = async () => {
    const out = await run(
      () =>
        board.id
          ? api.put(`/creative/canvas/boards/${seg(board.id)}`, { name: name.trim(), revision: board.revision })
          : api.post('/creative/canvas/boards', { product_slug: product.slug, ...(appId ? { app_id: appId } : {}), name: name.trim() }),
      board.id ? 'Renamed.' : 'Created.',
    );
    if (out) onSaved(itemOf(out));
  };
  return (
    <Modal
      title={board.id ? 'Rename the board' : 'New board'}
      yes={board.id ? 'Rename' : 'Create'}
      busy={busy}
      disabled={!name.trim()}
      onClose={onClose}
      onSubmit={save}
    >
      <Field label="Name">
        <input
          className="input"
          autoFocus
          value={name}
          maxLength={120}
          placeholder="Spring campaign"
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
    </Modal>
  );
}
