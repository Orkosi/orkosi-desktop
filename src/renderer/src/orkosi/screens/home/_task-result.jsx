/**
 * _task-result.jsx — what a task made (its text, its files, what it changed) and what Orkosi suggests to do next.
 *
 *   GET  /api/tasks/:id/outputs                      { data: [{ id, output_type, filename, content_preview, content_length, … }] }
 *   GET  /api/tasks/:id/outputs/:outputId/download   the whole of one, as a file
 *   GET  /api/tasks/:id/followups                    { data: [{ key, label, description, output_type }] }
 *   POST /api/tasks/:id/followups/:key/accept        files the suggested task, which is built as any other
 *   POST /api/tasks/:id/followups/:key/dismiss
 */
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Copy, Facts, Icon, Panel, Picture, Prose, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Lines } from './_parts.jsx';
import { isEnded, notesOf, typeWord } from './_words.js';

const isText = (o) => /^(text|application\/(json|xml))/.test(o.mime_type || '') || Boolean(o.content_preview);

export function Result({ task, status }) {
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const made = useLoad(() => api.get(`/tasks/${task.id}/outputs`), [task.id, task.status]);
  const outputs = listOf(made.data, 'outputs');
  const changed = status?.changed?.files?.length || 0;
  const said = isEnded(task) ? task.outcome_line || task.output_summary || notesOf(task.completion_notes) : '';
  if (!outputs.length && !said && !changed) return null;
  return (
    <Panel title={isEnded(task) ? 'The result' : 'So far'}>
      {said && <Prose text={said} />}
      {changed > 0 && (
        <details className="hm-more">
          <summary>
            {changed} {changed === 1 ? 'file' : 'files'} changed
            {status.changed.lines_added > 0 && `, ${status.changed.lines_added.toLocaleString()} lines added`}
          </summary>
          <ul className="mono">
            {status.changed.files.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </details>
      )}
      {outputs.map((o) => {
        const file = `/tasks/${task.id}/outputs/${o.id}/download`;
        const cut = o.content_length > String(o.content_preview || '').length;
        const preview = cut ? `${o.content_preview}…` : o.content_preview;
        const structured = o.output_type === 'data' || /^(text\/csv|application\/json)\b/i.test(o.mime_type || '');
        return (
          <article key={o.id} className="hm-output">
            <header>
              <strong>{o.filename || typeWord(o.output_type)}</strong>
              <span className="muted hm-small">
                {[typeWord(o.output_type), o.file_size > 0 && fmt.bytes(o.file_size), fmt.time(o.created_at)].filter(Boolean).join(' · ')}
              </span>
            </header>
            {/^image\//.test(o.mime_type || '') && (
              <Picture src={o.metadata?.url || `/api${file}`} alt={o.filename || 'The picture it made'} fit="contain" />
            )}
            {o.content_preview && (structured ? <pre className="hm-data">{preview}</pre> : <Prose text={preview} />)}
            <div className="row">
              {isText(o) && !cut && <Copy text={o.content_preview} />}
              <button
                type="button"
                className="btn btn-sm"
                disabled={busy}
                onClick={async () => {
                  const out = await run(() => api.save(file, undefined, o.filename || undefined));
                  if (out?.saved) toast('Saved on this computer.', 'ok');
                }}
              >
                <Icon name="download" /> Save on this computer
              </button>
            </div>
          </article>
        );
      })}
      {task.pr_url && <Facts items={[['Change', `#${task.pr_number}`]]} />}
    </Panel>
  );
}

export function Next({ id, onOpen }) {
  const ideas = useLoad(() => api.get(`/tasks/${id}/followups`), [id]);
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const list = listOf(ideas.data, 'followups');
  if (!list.length) return null;
  const start = async (idea) => {
    const yes = await confirm({
      title: idea.label,
      body: `${idea.description ? `${idea.description} ` : ''}It becomes a new task and is charged as usual.`,
      yes: 'Start it',
    });
    if (!yes) return;
    const out = itemOf(await run(() => api.post(`/tasks/${id}/followups/${seg(idea.key)}/accept`), 'It is in your task list.'));
    if (out?.task?.id) onOpen(Number(out.task.id));
  };
  const hide = async (idea) => {
    if (await run(() => api.post(`/tasks/${id}/followups/${seg(idea.key)}/dismiss`))) ideas.reload(true);
  };
  return (
    <Panel title="What to do next" flush>
      {asking}
      <Lines
        items={list.map((idea) => ({
          id: idea.key,
          title: idea.label,
          sub: idea.description,
          right: (
            <>
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => start(idea)}>
                Start
              </button>
              <button type="button" className="icon-btn" aria-label={`Hide ${idea.label}`} disabled={busy} onClick={() => hide(idea)}>
                <Icon name="x" size={13} />
              </button>
            </>
          ),
        }))}
      />
    </Panel>
  );
}
