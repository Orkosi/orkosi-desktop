/**
 * _task-files.jsx — the files a person gives a task (a screenshot, a mock, a document): picked while it is written,
 * and listed, added, kept on this computer or taken off once it exists.
 *
 *   GET    /api/customer/agents/tasks/:id/attachments                 { attachments: [{ id, original_name, mime_type, file_size }] }
 *   POST   /api/customer/agents/tasks/:id/attachments                 a form with one `file`
 *   GET    /api/customer/agents/tasks/:id/attachments/:fileId/download
 *   DELETE /api/customer/agents/tasks/:id/attachments/:fileId
 */
import { useRef } from 'react';
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Icon, Panel, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Lines } from './_parts.jsx';

const MOST = 10;
const pathOf = (id) => `/customer/agents/tasks/${id}/attachments`;

/** Sends the files one by one, as the server takes them; answers the refusals in its words. */
export async function sendFiles(id, files) {
  const refused = [];
  for (const file of files) {
    try {
      await api.upload(pathOf(id), [{ field: 'file', file }]);
    } catch (err) {
      refused.push(`${file.name}: ${err.message}`);
    }
  }
  return refused;
}

/** The files picked for a task that does not exist yet. */
export function PickFiles({ files, onChange }) {
  const input = useRef(null);
  const add = (more) => onChange([...files, ...more].slice(0, MOST));
  return (
    <div
      className="hm-drop"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        add(e.dataTransfer.files);
      }}
    >
      <button type="button" className="btn btn-sm" disabled={files.length >= MOST} onClick={() => input.current?.click()}>
        <Icon name="paperclip" /> Add files
      </button>
      <span className="muted hm-small">Or drop a screenshot here. Up to {MOST}.</span>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        aria-label="Files of the task"
        onChange={(e) => {
          add(e.target.files);
          e.target.value = '';
        }}
      />
      {files.map((f, n) => (
        <span key={`${f.name}-${n}`} className="hm-file">
          {f.name}
          <button type="button" aria-label={`Leave out ${f.name}`} onClick={() => onChange(files.filter((_, i) => i !== n))}>
            <Icon name="x" size={11} />
          </button>
        </span>
      ))}
    </div>
  );
}

export function Files({ id, canEdit }) {
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const input = useRef(null);
  const read = useLoad(() => api.get(pathOf(id)), [id]);
  const files = listOf(read.data, 'attachments');
  const add = async (picked) => {
    const refused = await run(() => sendFiles(id, picked));
    if (refused?.length) toast(refused.join(' '));
    else if (refused) toast('Added.', 'ok');
    read.reload(true);
  };
  const save = async (f) => {
    const out = await run(() => api.save(`${pathOf(id)}/${f.id}/download`, undefined, f.original_name));
    if (out?.saved) toast('Saved on this computer.', 'ok');
  };
  const remove = async (f) => {
    const yes = await confirm({
      title: 'Remove this file?',
      body: `"${f.original_name}" is taken off the task.`,
      yes: 'Remove',
      danger: true,
    });
    if (yes && (await run(() => api.del(`${pathOf(id)}/${f.id}`), 'Removed.'))) read.reload(true);
  };
  if (!files.length && !canEdit) return null;
  return (
    <Panel
      title="Files"
      flush
      actions={
        canEdit &&
        files.length < MOST && (
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => input.current?.click()}>
            <Icon name="paperclip" /> Add files
          </button>
        )
      }
    >
      {asking}
      <input
        ref={input}
        type="file"
        multiple
        hidden
        aria-label="Files to add"
        onChange={(e) => {
          const picked = [...e.target.files];
          e.target.value = '';
          if (picked.length) add(picked);
        }}
      />
      <Lines
        empty={read.error ? read.error.message : 'No files on this task.'}
        items={files.map((f) => ({
          id: f.id,
          icon: 'file-text',
          title: f.original_name || f.filename,
          sub: f.file_size > 0 && fmt.bytes(f.file_size),
          right: (
            <>
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => save(f)}>
                Save
              </button>
              {canEdit && (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Remove ${f.original_name}`}
                  disabled={busy}
                  onClick={() => remove(f)}
                >
                  <Icon name="x" size={13} />
                </button>
              )}
            </>
          ),
        }))}
      />
    </Panel>
  );
}
