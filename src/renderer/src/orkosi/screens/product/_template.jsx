/**
 * _template.jsx — the template behind the product: the version it runs, the newest one, what is new in it, and the
 * update itself (which brings a new version to Development; the product's own code stays).
 *
 *   GET  /api/customer-apps/:app/template/version                  current, latest, changelog, the server's sentence
 *   GET  /api/customer-apps/:app/template/updates                  { by_itself, says }
 *   PUT  /api/customer-apps/:app/template/updates                  { by_itself }
 *   POST /api/customer-apps/:app/template/upgrade                  { target_version }
 *   POST /api/customer-apps/:app/template/upgrades/:id/retry|revert
 */
import { useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { Badge, Facts, Icon, Modal, Out, Panel, Prose, Toggle, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { appPath } from './_parts.jsx';

const RUNNING = ['queued', 'running'];

function WhatsNew({ info, onClose }) {
  const list = (info.changelog || []).slice(0, 12);
  return (
    <Modal title="What is new" hint="The releases between the version you run and the newest one." onClose={onClose} wide>
      {list.map((release) => (
        <section key={release.version}>
          <h3>
            {release.title || 'Release'} <span className="muted">· v{release.version}</span>
          </h3>
          <p className="muted">{fmt.date(release.released_at)}</p>
          <Prose text={release.notes_md} />
        </section>
      ))}
      {(info.changelog || []).length > list.length && <p className="muted">And {info.changelog.length - list.length} older releases.</p>}
    </Modal>
  );
}

export function TemplatePanel({ app }) {
  const base = `${appPath(app)}/template`;
  const version = useLoad(() => api.get(`${base}/version`).then(itemOf), [app.id], { every: 20000 });
  const updates = useLoad(() => api.get(`${base}/updates`).then(itemOf), [app.id]);
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [news, setNews] = useState(false);

  const info = version.data;
  const card = info?.card;
  // (a project with its own code has no template to update: nothing to say here)
  if (!info?.current?.version || ['own_code', 'unknown'].includes(card?.state)) return null;
  const newest = String(card?.latest_version || info.latest?.version || info.current.version);
  const behind = newest !== String(info.current.version);
  const pending = info.pending_upgrade;
  const last = info.last_upgrade;
  const name = info.template?.name || 'Product template';

  const upgrade = async () => {
    const yes = await confirm({
      title: `Update to version ${newest}?`,
      body: 'Orkosi brings the new version to Development and keeps your own code. It shows under the changes waiting for you when it is ready.',
      yes: 'Update',
    });
    if (yes && (await run(() => api.post(`${base}/upgrade`, { target_version: newest }), `The update to version ${newest} started.`)))
      version.reload();
  };
  const again = async () =>
    (await run(() => api.post(`${base}/upgrades/${seg(pending?.id || last.id)}/retry`), 'Started again.')) && version.reload();
  const undo = async () => {
    const yes = await confirm({
      title: 'Undo the last update?',
      body: `Orkosi proposes a change that takes version ${last.to_version} out again and goes back to ${last.from_version}.`,
      yes: 'Undo update',
      danger: true,
    });
    if (yes && (await run(() => api.post(`${base}/upgrades/${seg(last.id)}/revert`), 'The undo started.'))) version.reload();
  };

  return (
    <Panel
      title="Template"
      hint={card?.sentence || 'The shared parts of your product, kept up to date by Orkosi.'}
      actions={
        <>
          {info.changelog?.length > 0 && (
            <button type="button" className="btn btn-sm" onClick={() => setNews(true)}>
              See what is new
            </button>
          )}
          {behind && card?.can_upgrade && !RUNNING.includes(pending?.status) && (
            <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={upgrade}>
              <Icon name="circle-arrow-up" /> Update
            </button>
          )}
        </>
      }
    >
      {asking}
      {news && <WhatsNew info={info} onClose={() => setNews(false)} />}
      <div className="ok-stack">
        <Facts
          items={[
            ['Template', /template$/i.test(name) ? name : `${name} template`],
            ['Your version', `${info.current.version}${info.current.released_at ? `, ${fmt.date(info.current.released_at)}` : ''}`],
            [
              'Newest version',
              behind ? `${newest}${info.latest?.released_at ? `, ${fmt.date(info.latest.released_at)}` : ''}` : 'You have it',
            ],
            [
              'Behind',
              behind && info.versions_behind > 0 ? `${info.versions_behind} release${info.versions_behind === 1 ? '' : 's'}` : null,
            ],
          ]}
        />
        {pending && (
          <div className="pd-bar">
            <Badge tone={RUNNING.includes(pending.status) ? 'info' : pending.status === 'failed' ? 'bad' : 'warn'}>
              {pending.status === 'pr_open' ? 'Waiting for you' : fmt.words(pending.status)}
            </Badge>
            <span>Update to version {pending.to_version}</span>
            {pending.pr_url && <Out href={pending.pr_url}>See the change</Out>}
            {['failed', 'conflicts'].includes(pending.status) && (
              <button type="button" className="btn btn-sm" disabled={busy} onClick={again}>
                Try again
              </button>
            )}
          </div>
        )}
        {last?.undoable && (
          <div className="pd-bar">
            <span className="muted">
              Updated to version {last.to_version} {fmt.ago(last.finished_at)}
            </span>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={undo}>
              Undo update
            </button>
          </div>
        )}
        {updates.data && (
          <Toggle
            checked={updates.data.by_itself}
            disabled={busy}
            label="Bring updates by themselves"
            hint={updates.data.says}
            onChange={async (on) => {
              const saved = await run(() => api.put(`${base}/updates`, { by_itself: on }).then(itemOf), 'Saved.');
              if (saved) updates.setData(saved);
            }}
          />
        )}
      </div>
    </Panel>
  );
}
