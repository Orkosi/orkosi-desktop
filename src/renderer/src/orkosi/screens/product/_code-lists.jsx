/**
 * _code-lists.jsx — the branches, the commits, the issues and the pull requests of the product's repository.
 *
 *   GET  /api/customer-apps/:app/code/branches
 *   GET  /api/customer-apps/:app/code/commits?branch=…&page=…&per_page=30
 *   GET  /api/customer-apps/:app/github-issues             open issues, with the task each already has
 *   POST /api/customer-apps/:app/github-issues/:number/task
 *   GET  /api/customer-apps/:app/pending-changes           open pull requests with their checks (`state=closed`: done ones)
 *   POST /api/customer-apps/:app/pending-changes/:number/apply|dismiss
 */
import { useState } from 'react';
import { api, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Load, Out, Panel, Rows, Table, Tabs, fmt, toneOf, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { STATUS_WORDS } from '../../../desktop.js';
import { appPath, commitTitle, usePages } from './_parts.jsx';

const KINDS = {
  production: 'Production',
  development: 'Development',
  edit: 'Edits',
  agent: 'Task',
  task: 'Task',
  template: 'Template update',
};

export function Branches({ app, onOpen }) {
  const list = useLoad(() => api.get(`${appPath(app)}/code/branches`), [app.id]);
  return (
    <Panel title="Branches" flush>
      <Load state={list}>
        {(body) => (
          <Table
            label="Branches"
            rows={listOf(body)}
            keyOf={(b) => b.name}
            onRow={(b) => onOpen(b.name)}
            cols={[
              { key: 'name', label: 'Branch', mono: true },
              { key: 'kind', label: 'For', render: (b) => (KINDS[b.kind] ? <Badge>{KINDS[b.kind]}</Badge> : '') },
              { key: 'last', label: 'Last change', render: (b) => (b.last_commit ? commitTitle(b.last_commit) : '') },
              { key: 'when', label: 'When', align: 'right', render: (b) => fmt.ago(b.last_commit?.date) },
            ]}
          />
        )}
      </Load>
    </Panel>
  );
}

export function Commits({ app, branch }) {
  const { go } = useOrkosi();
  const { state, older, next } = usePages(
    (page) => api.get(`${appPath(app)}/code/commits`, { branch, page, per_page: 30 }),
    [app.id, branch],
  );
  return (
    <Panel title="Commits" hint={`On ${branch}, newest first`} flush>
      <Load
        state={state}
        isEmpty={(b) => !older.length && !listOf(b).length}
        empty={<Empty icon="git-commit-horizontal" title="No commit yet" />}
      >
        {(body) => (
          <>
            <Rows
              items={[...older, ...listOf(body)].map((c) => ({
                id: c.sha,
                icon: 'git-commit-horizontal',
                title: commitTitle(c),
                sub: [c.author, fmt.ago(c.date)].filter(Boolean).join(' · '),
                right: (
                  <>
                    {c.task_id && (
                      <button type="button" className="ok-out" onClick={() => go('tasks', { task: Number(c.task_id) })}>
                        Task #{c.task_id}
                      </button>
                    )}
                    {c.url ? (
                      <Out href={c.url}>{String(c.sha).slice(0, 7)}</Out>
                    ) : (
                      <span className="mono">{String(c.sha).slice(0, 7)}</span>
                    )}
                  </>
                ),
              }))}
            />
            {body?.meta?.has_more && (
              <div className="pd-foot">
                <button type="button" className="btn btn-sm" onClick={() => next(listOf(body))}>
                  Show older commits
                </button>
              </div>
            )}
          </>
        )}
      </Load>
    </Panel>
  );
}

export function Issues({ app }) {
  const { role, go, product } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const list = useLoad(() => api.get(`${appPath(app)}/github-issues`), [app.id]);
  const make = async (issue) => {
    const yes = await confirm({
      title: 'Make a task of this issue?',
      body: `Orkosi starts on "${issue.title}" as a task on ${product.name}. A task uses credits.`,
      yes: 'Create the task',
    });
    if (yes && (await run(() => api.post(`${appPath(app)}/github-issues/${seg(issue.number)}/task`), 'The task is on its way.')))
      list.reload();
  };
  const all = list.data?.meta?.repo?.issues_url;
  return (
    <Panel
      title="Issues"
      hint="Open issues of the repository. Orkosi can take one as a task."
      flush
      actions={all && <Out href={all}>On GitHub</Out>}
    >
      {asking}
      <Load
        state={list}
        isEmpty={(b) => !listOf(b).length}
        empty={
          <Empty icon="circle-dot" title="No open issue">
            An issue opened on the repository shows here and can become a task.
          </Empty>
        }
      >
        {(body) => (
          <Rows
            items={listOf(body).map((i) => ({
              id: i.number,
              icon: 'circle-dot',
              title: i.title,
              sub: [`#${i.number}`, i.author && `by ${i.author}`, fmt.ago(i.created_at), ...(i.labels || [])].filter(Boolean).join(' · '),
              right: (
                <>
                  {i.task ? (
                    <button type="button" className="ok-out" onClick={() => go('tasks', { task: Number(i.task.id) })}>
                      Task #{i.task.id}: {STATUS_WORDS[i.task.status] || fmt.words(i.task.status)}
                    </button>
                  ) : (
                    role !== 'viewer' && (
                      <button type="button" className="btn btn-sm" disabled={busy} onClick={() => make(i)}>
                        Make it a task
                      </button>
                    )
                  )}
                  {i.url && <Out href={i.url}>Open</Out>}
                </>
              ),
            }))}
          />
        )}
      </Load>
    </Panel>
  );
}

const CHECK = {
  ready: ['Checks passed', 'ok'],
  checking: ['Checking', 'info'],
  waiting: ['Waiting for checks', 'muted'],
  failed: ['Checks failed', 'bad'],
  conflicts: ['Conflicts', 'bad'],
  no_checks: ['No checks', 'muted'],
  merged: ['Applied', 'ok'],
  closed: ['Dismissed', 'muted'],
};

export function PullRequests({ app }) {
  const { role } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [which, setWhich] = useState('open');
  const list = useLoad(
    () => api.get(`${appPath(app)}/pending-changes`, which === 'closed' ? { state: 'closed' } : undefined),
    [app.id, which],
    { every: 30000 },
  );
  const act = async (change, how) => {
    const apply = how === 'apply';
    const yes = await confirm({
      title: apply ? `Apply "${change.title}"?` : `Dismiss "${change.title}"?`,
      body: apply
        ? 'It is added to the code of the product and deployed to Development.'
        : 'The pull request is closed and its change is not added to the product.',
      yes: apply ? 'Apply' : 'Dismiss',
      danger: !apply,
    });
    if (
      yes &&
      (await run(() => api.post(`${appPath(app)}/pending-changes/${seg(change.number)}/${how}`), apply ? 'Applied.' : 'Dismissed.'))
    )
      list.reload();
  };
  return (
    <Panel
      title="Pull requests"
      hint="Changes proposed to the code, waiting for a yes."
      flush
      actions={
        <Tabs
          label="Pull request status"
          value={which}
          onChange={setWhich}
          items={[
            { id: 'open', label: 'Open' },
            { id: 'closed', label: 'Closed' },
          ]}
        />
      }
    >
      {asking}
      <Load
        state={list}
        isEmpty={(b) => !listOf(b).length}
        empty={<Empty icon="git-pull-request" title={which === 'open' ? 'Nothing is waiting' : 'No closed pull request yet'} />}
      >
        {(body) => (
          <Rows
            items={listOf(body).map((c) => {
              const state = c.merged_at ? 'merged' : c.closed_at ? 'closed' : c.state;
              const [word, tone] = CHECK[state] || [fmt.words(state), toneOf(state)];
              return {
                id: c.number,
                icon: 'git-pull-request',
                title: c.title,
                sub: [`#${c.number}`, c.summary, which === 'open' && c.reason, fmt.ago(c.merged_at || c.closed_at || c.opened_at)]
                  .filter(Boolean)
                  .join(' · '),
                right: (
                  <>
                    <Badge tone={tone}>{word}</Badge>
                    {c.preview_url && <Out href={c.preview_url}>Preview</Out>}
                    {c.url && <Out href={c.url}>Open</Out>}
                    {which === 'open' && role !== 'viewer' && (
                      <>
                        <button type="button" className="btn btn-sm" disabled={busy} onClick={() => act(c, 'dismiss')}>
                          Dismiss
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          disabled={busy || !c.can_apply}
                          onClick={() => act(c, 'apply')}
                        >
                          Apply
                        </button>
                      </>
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
