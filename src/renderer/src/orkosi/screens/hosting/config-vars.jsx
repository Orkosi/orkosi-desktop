/**
 * config-vars.jsx — the settings and keys the running product reads. A secret is written and never shown again:
 * the server answers it without its value, and the screen draws dots.
 *
 *   GET    /api/customer-apps/:appId/hosting/environments/:env/env-vars          { vars, managed_keys, components }
 *   DELETE /api/customer-apps/:appId/hosting/environments/:env/env-vars/:key
 *   and the routes of _config-editor.jsx and _saved-keys.jsx
 */
import { useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { Badge, Copy, Load, Page, Panel, SearchBox, Table, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Btn, EnvTabs, HostingGate, Note, WithApp, useCanManage, useEnv, useHosting } from './_parts.jsx';
import { envWord } from './_words.js';
import { VarEditor, restarts, varsOf } from './_config-editor.jsx';
import { SavedKeys } from './_saved-keys.jsx';
import { revealKey, revealable, valueCell } from './r2-host-vars.js';

function Vars({ app, env }) {
  const can = useCanManage();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [editing, setEditing] = useState(null); // {} for a new one, or the variable
  const [find, setFind] = useState('');
  const [managed, setManaged] = useState(false);
  const [started, setStarted] = useState(false);
  // a secret's value, shown only when asked for (GET …/env-vars/:key/reveal, logged by the server); this screen is
  // remounted for another environment, so nothing revealed carries over
  const [revealed, setRevealed] = useState({});
  const [revealing, setRevealing] = useState(null);
  const state = useLoad(async () => itemOf(await api.get(`${app.hub}/hosting/environments/${env}/env-vars`)), [app.id, env]);
  const reveal = async (v) => {
    const at = revealKey(v);
    if (revealed[at] !== undefined) {
      setRevealed(({ [at]: _gone, ...rest }) => rest);
      return;
    }
    setRevealing(at);
    const out = await run(() => api.get(`${app.hub}/hosting/environments/${env}/env-vars/${seg(v.key)}/reveal`));
    setRevealing(null);
    if (out) setRevealed((prev) => ({ ...prev, [at]: itemOf(out)?.value ?? '' }));
  };
  const done = (deployment) => {
    setEditing(null);
    setStarted(Boolean(deployment));
    state.reload(true);
  };
  const remove = async (v) => {
    if (
      !(await confirm({
        title: `Delete ${v.key} from ${envWord(env)}?`,
        body: `Its value is gone and cannot be brought back. ${restarts(env)}`,
        yes: 'Delete',
        danger: true,
      }))
    )
      return;
    const out = await run(
      () => api.del(`${app.hub}/hosting/environments/${env}/env-vars/${seg(v.key)}`, v.component ? { component: v.component } : undefined),
      `${v.key} is deleted.`,
    );
    if (out) done(itemOf(out)?.deployment);
  };
  return (
    <>
      {asking}
      {started && (
        <Note>{envWord(env)} is restarting with your change. It usually takes a few minutes; the version is on the Deploys page.</Note>
      )}
      <Load state={state}>
        {(data) => {
          const wanted = varsOf(data).filter((v) => v.key.toLowerCase().includes(find.toLowerCase()));
          const own = wanted.filter((v) => !v.managed);
          const ours = wanted.filter((v) => v.managed);
          const cols = [
            {
              key: 'key',
              label: 'Name',
              render: (v) => (
                <span className="ho-cell">
                  <span className="mono">{v.key}</span>
                  {v.component && data.components.length > 1 && <span className="muted">{v.component}</span>}
                  {v.description && <span className="muted">{v.description}</span>}
                </span>
              ),
            },
            {
              key: 'value',
              label: 'Value',
              mono: true,
              render: (v) => {
                const cell = valueCell(v, revealed[revealKey(v)]);
                if (cell.kind === 'dots') return <span aria-label="A secret, not shown">{cell.text}</span>;
                if (cell.kind === 'clear')
                  return (
                    <span className="ho-value" data-revealed="clear">
                      {cell.text}
                    </span>
                  );
                if (cell.kind === 'empty')
                  return (
                    <span className="muted" data-revealed="empty">
                      {cell.text}
                    </span>
                  );
                return <span className={cell.kind === 'plain' ? 'ho-value' : 'muted'}>{cell.text}</span>;
              },
            },
            {
              key: 'kind',
              label: '',
              render: (v) => (
                <span className="row">
                  {v.managed ? <Badge>Managed by Orkosi</Badge> : v.is_secret ? <Badge tone="info">Secret</Badge> : null}
                  {v.required && <Badge tone="warn">Required</Badge>}
                </span>
              ),
            },
            { key: 'at', label: 'Changed', render: (v) => fmt.ago(v.updated_at) },
          ];
          return (
            <>
              <Panel
                title="Your variables"
                hint={`Read by ${envWord(env)}. A change restarts it.`}
                flush
                actions={
                  <>
                    <SearchBox value={find} onChange={setFind} placeholder="Find a variable" />
                    {can && (
                      <Btn icon="plus" kind="btn-primary" onClick={() => setEditing({})}>
                        Add a variable
                      </Btn>
                    )}
                  </>
                }
              >
                <Table
                  label="Your variables"
                  rows={own}
                  keyOf={(v) => `${v.component || ''}-${v.key}`}
                  empty={find ? 'No variable of yours has that name.' : 'You have not added any variable here.'}
                  cols={[
                    ...cols,
                    {
                      key: 'acts',
                      label: '',
                      align: 'right',
                      render: (v) => (
                        <span className="ho-acts">
                          {revealable(v, can) && (
                            <Btn
                              icon={revealed[revealKey(v)] !== undefined ? 'eye-off' : 'eye'}
                              busy={revealing === revealKey(v)}
                              aria-label={`${revealed[revealKey(v)] !== undefined ? 'Hide' : 'Reveal'} ${v.key}`}
                              onClick={() => reveal(v)}
                            >
                              {revealed[revealKey(v)] !== undefined ? 'Hide' : 'Reveal'}
                            </Btn>
                          )}
                          {!v.is_secret && v.value && <Copy text={v.value} />}
                          {v.is_secret && revealed[revealKey(v)] && <Copy text={revealed[revealKey(v)]} />}
                          {can && (
                            <>
                              <Btn icon="pencil" busy={busy} aria-label={`Change ${v.key}`} onClick={() => setEditing(v)} />
                              <Btn icon="trash-2" kind="btn-ghost" busy={busy} aria-label={`Delete ${v.key}`} onClick={() => remove(v)} />
                            </>
                          )}
                        </span>
                      ),
                    },
                  ]}
                />
              </Panel>
              <Panel
                title="Managed by Orkosi"
                hint="Your product needs these to run. Orkosi writes them and keeps them right."
                flush
                actions={<Btn onClick={() => setManaged(!managed)}>{managed ? 'Hide' : `Show ${ours.length}`}</Btn>}
              >
                {managed && <Table label="Managed by Orkosi" rows={ours} keyOf={(v) => `${v.component || ''}-${v.key}`} cols={cols} />}
              </Panel>
              {editing && (
                <VarEditor
                  app={app}
                  env={env}
                  data={data}
                  given={editing.key ? editing : null}
                  onClose={() => setEditing(null)}
                  onDone={done}
                />
              )}
            </>
          );
        }}
      </Load>
    </>
  );
}

function ConfigVars({ app }) {
  const state = useHosting(app);
  const [env, setEnv] = useEnv();
  return (
    <Page hint="Settings and keys your running product reads.">
      <HostingGate app={app} state={state}>
        {() => (
          <>
            <EnvTabs value={env} onChange={setEnv} />
            <Vars key={env} app={app} env={env} />
            <SavedKeys app={app} />
          </>
        )}
      </HostingGate>
    </Page>
  );
}

export default function ConfigVarsScreen() {
  return <WithApp>{(app) => <ConfigVars key={app.id} app={app} />}</WithApp>;
}
