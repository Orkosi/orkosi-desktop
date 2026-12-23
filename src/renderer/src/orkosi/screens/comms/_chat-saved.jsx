/**
 * _chat-saved.jsx: the replies a team keeps ready for Chats (typed as "/" and their short name in the reply box).
 * Routes: GET, POST `…/user-chats/canned`, PATCH, DELETE `…/user-chats/canned/:id`.
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { Load, Modal, Rows, useAct, useConfirm } from '../../kit.jsx';
import { FormModal } from './_parts.jsx';

const FIELDS = [
  { key: 'title', label: 'Title', required: true, max: 120 },
  { key: 'shortcut', label: 'Short name', hint: 'Small letters, numbers and dashes. Type / and this name in a reply.', max: 40 },
  { key: 'body', label: 'Reply', type: 'area', rows: 6, required: true },
];

export function SavedReplies({ base, state, onClose }) {
  const [form, setForm] = useState(null);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const remove = async (row) => {
    if (!(await confirm({ title: `Delete "${row.title}"?`, body: 'Your team can no longer use this reply.', yes: 'Delete', danger: true })))
      return;
    if (await run(() => api.del(`${base}/canned/${row.id}`), 'Deleted.')) state.reload(true);
  };
  if (asking) return asking;
  if (form)
    return (
      <FormModal
        title={form.id ? 'Change the reply' : 'New saved reply'}
        fields={FIELDS}
        start={form}
        onClose={() => setForm(null)}
        onSave={async (v) => {
          await (form.id ? api.patch(`${base}/canned/${form.id}`, v) : api.post(`${base}/canned`, v));
          await state.reload(true);
        }}
      />
    );
  return (
    <Modal
      title="Saved replies"
      hint="Answers your team sends often. In a chat, type / to put one in the reply."
      onClose={onClose}
      wide
      footer={
        <div className="row end">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Close
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setForm({})}>
            New reply
          </button>
        </div>
      }
    >
      <Load state={state}>
        {(body) => (
          <Rows
            empty="No saved reply yet."
            items={listOf(body).map((c) => ({
              id: c.id,
              title: c.title,
              sub: `${c.shortcut ? `/${c.shortcut} · ` : ''}${c.body}`,
              right: (
                <>
                  <button type="button" className="btn btn-sm" onClick={() => setForm(c)}>
                    Edit
                  </button>
                  <button type="button" className="btn btn-sm" disabled={busy} onClick={() => remove(c)}>
                    Delete
                  </button>
                </>
              ),
            }))}
          />
        )}
      </Load>
    </Modal>
  );
}
