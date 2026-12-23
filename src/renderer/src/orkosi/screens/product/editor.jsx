/**
 * Product › Code editor — changing the product: its files in the app's own code editor (a save is a commit on the
 * branch in front), the design and the words of its page, the assistant that writes a change for you to accept, and
 * every version before with the way back to it. The live preview runs at Orkosi and opens in the person's browser.
 *
 *   GET   /api/customer-apps/:app/editor                 the repository, the branch in front, what may be written
 *   and the routes of each part: _editor-branch.jsx, _editor-files.jsx, _editor-page.jsx, _editor-assistant.jsx,
 *   _editor-versions.jsx
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Empty, Icon, Load, Page, Tabs, useConfirm, useLoad } from '../../kit.jsx';
import { appPath, withApp } from './_parts.jsx';
import { BranchBar, LivePreview } from './_editor-branch.jsx';
import { EditorFiles } from './_editor-files.jsx';
import { PageDesign } from './_editor-page.jsx';
import { Assistant } from './_editor-assistant.jsx';
import { Versions } from './_editor-versions.jsx';

function Editor({ app }) {
  const { go } = useOrkosi();
  const [tab, setTab] = useState('files');
  const [branch, setBranch] = useState('');
  const [dirty, setDirty] = useState(false);
  // (a change of the branch by a commit or a restore: every part reads again)
  const [turn, setTurn] = useState(0);
  const [confirm, asking] = useConfirm();
  const space = useLoad(() => api.get(`${appPath(app)}/editor`, branch ? { branch } : undefined).then(itemOf), [app.id, branch]);
  const changed = () => setTurn((n) => n + 1);

  /** Leaving a file with unsaved changes is asked about first. */
  const leave = async (then) => {
    if (
      dirty &&
      !(await confirm({ title: 'Leave without saving?', body: 'Your changes to the open file are not saved.', yes: 'Leave', danger: true }))
    )
      return;
    setDirty(false);
    then();
  };

  return (
    <Page
      actions={
        <button type="button" className="btn" onClick={() => leave(() => go('environments'))}>
          <Icon name="rocket" /> Publish
        </button>
      }
    >
      {asking}
      <Load
        state={space}
        isEmpty={(d) => !d?.repo}
        empty={
          <Empty icon="folder-git-2" title="No repository yet">
            The code of this product can be edited here once Orkosi has set its repository up.
          </Empty>
        }
      >
        {(data) => {
          const on = data.branch;
          const allowed = data.entitlement?.allowed !== false;
          const writable = data.writable !== false && allowed;
          return (
            <>
              <BranchBar app={app} space={data} turn={turn} onBranch={(name) => leave(() => setBranch(name))} onChanged={changed} />
              {!allowed && (
                <p className="pd-note is-warn">
                  {data.entitlement.reason || 'Editing is not in your plan.'}{' '}
                  <button type="button" className="ok-out" onClick={() => go('plan')}>
                    See the plans
                  </button>
                </p>
              )}
              {allowed && !writable && <p className="pd-note">This branch is read only. Start a branch of your own to change it.</p>}
              <LivePreview app={app} branch={on} data={data} />
              <Tabs
                value={tab}
                onChange={(next) => leave(() => setTab(next))}
                items={[
                  { id: 'files', label: 'Files' },
                  { id: 'page', label: 'Page and texts' },
                  { id: 'assistant', label: 'Assistant' },
                  { id: 'versions', label: 'Versions' },
                ]}
              />
              {tab === 'files' && (
                <EditorFiles
                  key={`${on}:${turn}`}
                  app={app}
                  branch={on}
                  writable={writable}
                  dirty={dirty}
                  onDirty={setDirty}
                  leave={leave}
                />
              )}
              {tab === 'page' && <PageDesign key={on} app={app} branch={on} writable={writable} onChanged={changed} />}
              {tab === 'assistant' && (
                <Assistant key={on} app={app} branch={on} prices={data.prices} writable={writable} onChanged={changed} />
              )}
              {tab === 'versions' && (
                <Versions key={`${on}:${turn}`} app={app} branch={on} head={data.head} writable={writable} onChanged={changed} />
              )}
            </>
          );
        }}
      </Load>
    </Page>
  );
}

export default withApp(Editor);
