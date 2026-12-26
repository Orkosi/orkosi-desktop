/**
 * Product › Code — the repository behind the product, to read: its files, branches and commits, the issues people
 * opened and the pull requests waiting. Editing can happen in the shared editor or the Build folder on this computer.
 *
 *   GET /api/customer-apps/:app/code?branch=…          the repository, its state in words, the branches
 *   and the routes of each tab: _code-files.jsx, _code-lists.jsx
 */
import { useState } from 'react';
import { call } from '../../../desktop.js';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Copy, Empty, Icon, Load, Out, Page, Tabs, fmt, useLoad } from '../../kit.jsx';
import { appPath, withApp } from './_parts.jsx';
import { CodeFiles } from './_code-files.jsx';
import { Branches, Commits, Issues, PullRequests } from './_code-lists.jsx';

/** What a repository that cannot be shown says, in the website's words. */
const TITLES = {
  no_repository: 'No repository yet',
  empty_repository: 'The repository is empty',
  access_denied: 'Orkosi cannot read this repository',
  no_token: 'Orkosi cannot read this repository',
  github_error: 'The repository host did not answer',
  rate_limited: 'Repository reads are paused for a moment',
  branch_not_found: 'Branch not found',
};

/** Development is so many changes ahead of what is live. */
function driftWords(d) {
  const ahead = Number(d.dev_ahead_of_prod);
  if (!Number.isFinite(ahead) || d.dev_ahead_of_prod === null) return null;
  return ahead > 0
    ? `Development is ahead of production by ${fmt.num(ahead)} ${ahead === 1 ? 'commit' : 'commits'}.`
    : 'Everything on Development is in production.';
}

function Code({ app }) {
  const { role, params, go } = useOrkosi();
  const [tab, setTab] = useState(params.tab === 'commits' ? 'commits' : 'files');
  const [branch, setBranch] = useState(params.branch || '');
  const code = useLoad(() => api.get(`${appPath(app)}/code`, branch ? { branch } : undefined).then(itemOf), [app.id, branch]);
  const repo = code.data?.repo;
  const on = code.data?.branch || branch;
  return (
    <Page
      actions={
        <>
          {role !== 'viewer' && (
            <button className="btn btn-sm" onClick={() => go('editor', { branch: on })}>
              Shared editor
            </button>
          )}
          {repo?.url && <Copy text={`git clone ${repo.url}.git`} label="Copy clone command" />}
          {role !== 'viewer' && (
            <button
              type="button"
              className="btn btn-primary"
              title="The Build place: the product's folder on this computer, its files and your coding tool"
              onClick={() => call('app:set-tab', 'build').catch(() => {})}
            >
              <Icon name="pencil" /> Change it on this computer
            </button>
          )}
        </>
      }
    >
      <Load state={code}>
        {(data) =>
          !data?.repo || TITLES[data.state] ? (
            <Empty
              icon="folder-git-2"
              title={TITLES[data?.state] || 'No repository yet'}
              action={
                <div className="row">
                  {data?.state === 'branch_not_found' && (
                    <button type="button" className="btn btn-sm" onClick={() => setBranch('')}>
                      Show the main one
                    </button>
                  )}
                  <button type="button" className="btn btn-sm" onClick={() => code.reload()}>
                    <Icon name="rotate-cw" /> Look again
                  </button>
                </div>
              }
            >
              {data?.reason || 'The code of this product shows here once Orkosi has set its repository up.'}
            </Empty>
          ) : (
            <>
              <div className="pd-bar">
                <Icon name="folder-git-2" />
                <Out href={data.repo.url}>
                  {data.repo.owner}/{data.repo.repo}
                </Out>
                <span className="muted">{driftWords(data)}</span>
                <span className="pd-push row">
                  <select className="input" aria-label="Branch" value={on} onChange={(e) => setBranch(e.target.value)}>
                    {(data.branches || []).map((b) => (
                      <option key={b.name} value={b.name}>
                        {b.name}
                      </option>
                    ))}
                    {!(data.branches || []).some((b) => b.name === on) && <option value={on}>{on}</option>}
                  </select>
                </span>
              </div>
              <Tabs
                label="Repository sections"
                value={tab}
                onChange={setTab}
                items={[
                  { id: 'files', label: 'Files' },
                  { id: 'branches', label: 'Branches' },
                  { id: 'commits', label: 'Commits' },
                  { id: 'issues', label: 'Issues' },
                  { id: 'pulls', label: 'Pull requests' },
                ]}
              />
              {data.state === 'branch_fallback' && data.reason && <p className="pd-note">{data.reason}</p>}
              {tab === 'files' && <CodeFiles key={on} app={app} branch={on} />}
              {tab === 'branches' && (
                <Branches
                  app={app}
                  onOpen={(name) => {
                    setBranch(name);
                    setTab('files');
                  }}
                />
              )}
              {tab === 'commits' && <Commits key={on} app={app} branch={on} />}
              {tab === 'issues' && <Issues app={app} />}
              {tab === 'pulls' && <PullRequests app={app} />}
            </>
          )
        }
      </Load>
    </Page>
  );
}

export default withApp(Code);
