/**
 * _next.jsx — what to do next with the product, from the product's own state: the steps that block, complete or grow
 * it, and the follow-ups of finished tasks. Shared by the overview and its widgets.
 *
 *   GET  /api/customer-apps/:appId/next-steps       { data: { steps: [{ key, kind, title, fact, action, task }], more, dismiss_days } }
 *   POST …/next-steps/:key/task | /task/estimate | /dismiss
 *   GET  /api/customer-apps/:appId/next-tasks       { data: [{ key, label, description, parent: { id } }] }
 *   POST /api/tasks/:parent/followups/:key/accept | /dismiss
 */
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Icon, Load, Panel, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Lines } from './_parts.jsx';
import { pageOf, quoteWords } from './_words.js';

const KINDS = {
  blocks: ['Blocks your product', 'bad'],
  completes: ['Completes your product', 'info'],
  grows: ['Grows your product', 'ok'],
};

export function NextSteps({ base, canEdit, title = 'What to do next' }) {
  const { go, toast } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const read = useLoad(() => api.get(`${base}/next-steps`), [base]);
  const body = itemOf(read.data) || {};

  const make = async (step) => {
    // (the price is asked first; when it cannot be read the question is still asked, without a figure)
    const quote = await api.post(`${base}/next-steps/${seg(step.key)}/task/estimate`).then(itemOf, () => null);
    const yes = await confirm({
      title: step.action.task?.title || step.title,
      body: `Orkosi builds this as a task, charged on what it actually uses. ${quoteWords(quote)}`.trim(),
      yes: 'Create task',
    });
    if (!yes) return;
    const out = itemOf(await run(() => api.post(`${base}/next-steps/${seg(step.key)}/task`)));
    if (!out) return;
    toast(out.deduplicated ? 'That task was already there.' : 'The task is created.', 'ok');
    if (out.task_id) go('tasks', { task: Number(out.task_id) });
  };
  const hide = async (step) => {
    const days = body.dismiss_days ? `Hidden for ${body.dismiss_days} days.` : 'Hidden.';
    if (await run(() => api.post(`${base}/next-steps/${seg(step.key)}/dismiss`), days)) read.reload(true);
  };
  const press = (step) => {
    const made = step.task?.id || step.task?.task_id;
    if (made) return ['See the task', () => go('tasks', { task: Number(made) })];
    if (step.action?.type === 'task') return canEdit ? [step.action.label || 'Create task', () => make(step)] : null;
    const page = pageOf(step.action?.section);
    return page ? [step.action.label || 'Open', () => go(page)] : null;
  };
  return (
    <Panel title={title} hint={body.more > 0 ? `${body.more} more after these` : undefined} flush>
      {asking}
      <Load state={read}>
        {() => (
          <Lines
            empty="Nothing is left to do right now."
            items={listOf(body.steps).map((step) => {
              const does = press(step);
              const [word, tone] = KINDS[step.kind] || [];
              return {
                id: step.key,
                title: step.title,
                sub: step.fact,
                right: (
                  <>
                    {word && <Badge tone={tone}>{word}</Badge>}
                    {does && (
                      <button type="button" className="btn btn-sm" disabled={busy} onClick={does[1]}>
                        {does[0]}
                      </button>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Hide ${step.title}`}
                        disabled={busy}
                        onClick={() => hide(step)}
                      >
                        <Icon name="x" size={13} />
                      </button>
                    )}
                  </>
                ),
              };
            })}
          />
        )}
      </Load>
    </Panel>
  );
}

export function NextTasks({ base, canEdit, title = 'What to build next', most = 6 }) {
  const { go } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const read = useLoad(() => api.get(`${base}/next-tasks`), [base]);
  const path = (idea) => `/tasks/${idea.parent?.id}/followups/${seg(idea.key)}`;
  const start = async (idea) => {
    const body = `${idea.description || ''} It becomes a new task and is charged as usual.`.trim();
    if (!(await confirm({ title: idea.label, body, yes: 'Start it' }))) return;
    const out = itemOf(await run(() => api.post(`${path(idea)}/accept`), 'It is in your task list.'));
    if (out?.task?.id) go('tasks', { task: Number(out.task.id) });
  };
  const hide = async (idea) => {
    if (await run(() => api.post(`${path(idea)}/dismiss`))) read.reload(true);
  };
  return (
    <Panel title={title} flush>
      {asking}
      <Load state={read}>
        {(body) => (
          <Lines
            empty="Ideas come here once a first task is finished."
            items={listOf(body)
              .slice(0, most)
              .map((idea) => ({
                id: `${idea.parent?.id}-${idea.key}`,
                title: idea.label,
                sub: idea.description,
                right: canEdit && (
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
        )}
      </Load>
    </Panel>
  );
}
