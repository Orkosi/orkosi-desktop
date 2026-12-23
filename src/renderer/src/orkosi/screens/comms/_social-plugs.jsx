/**
 * _social-plugs.jsx: plugs, a comment or a repost that happens by itself once a post does well. The card lists the
 * standing rules of accounts and the rules written for single posts, each as one sentence with how often it ran;
 * a plug can be paused, changed or removed, and the run log opened. Under the list, what each connected network
 * allows, with the reason where it allows less.
 * Routes (`/marketing/social`): GET /plugs/options, GET/POST /plugs, PATCH/DELETE /plugs/:id, GET /plugs/runs.
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { NetworkMark } from '../../NetworkMark.jsx';
import { networkLabel } from '../../network-marks.js';
import { Empty, Icon, Load, Modal, Out, Panel, Skeleton, StatusBadge, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { SOCIAL } from './_social-compose.jsx';
import { handleOf, metricLabel, plugAllows, plugCapable, plugSentence, runOutcome } from './_social-automation.js';
import { Item, List } from './_social-auto-parts.jsx';
import { PlugDialog } from './_social-plugs-form.jsx';

/** The run log (GET /plugs/runs): every time a plug ran or decided not to, newest first; of one plug, or of all. */
function RunLog({ plug, metrics, onClose }) {
  const state = useLoad(() => api.get(`${SOCIAL}/plugs/runs`, { plug_id: plug?.id, limit: 50 }), [plug?.id]);
  return (
    <Modal
      title={plug ? `Run log of ${plug.name}` : 'Run log'}
      hint="Each time a plug ran on a post, or its time ran out before the number was reached."
      onClose={onClose}
      wide
    >
      <Load
        state={state}
        skeleton={<Skeleton rows={3} cols={2} />}
        isEmpty={(b) => !listOf(b).length}
        empty={
          <Empty icon="scroll-text" title="No run yet">
            A run shows up here when a published post reaches the number, or when its time runs out.
          </Empty>
        }
      >
        {(body) => (
          <List label="Runs">
            {listOf(body).map((run) => {
              const out = runOutcome(run);
              return (
                <Item
                  key={run.id}
                  title={
                    <>
                      <NetworkMark id={run.platform} size={14} /> {run.plug_name} <StatusBadge status={out.status} label={out.label} />
                    </>
                  }
                  lines={[
                    `${fmt.time(run.created_at)} on ${networkLabel(run.platform)}${
                      run.metric_value !== null && run.metric_value !== undefined
                        ? `. ${fmt.num(run.metric_value)} ${metricLabel(run.metric, metrics)}${run.threshold ? ` of ${fmt.num(run.threshold)} needed` : ''}`
                        : ''
                    }.`,
                    !plug && run.post_excerpt ? `Post: ${run.post_excerpt}` : null,
                    run.detail ? (run.status === 'failed' ? { bad: true, text: run.detail } : run.detail) : null,
                  ]}
                  right={
                    run.permalink && <Out href={run.permalink}>{run.action === 'repost' ? 'Open the repost' : 'Open the comment'}</Out>
                  }
                />
              );
            })}
          </List>
        )}
      </Load>
    </Modal>
  );
}

export function Plugs({ accounts = [] }) {
  const options = useLoad(() => api.get(`${SOCIAL}/plugs/options`), []);
  // (connected accounts belong to the whole workspace, and so do the plugs that watch them: no product filter)
  const list = useLoad(() => api.get(`${SOCIAL}/plugs`, { limit: 100 }), []);
  const [editing, setEditing] = useState(null); // a plug, or 'new'
  const [log, setLog] = useState(null); // a plug, or 'all'
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const opts = options.data ? itemOf(options.data) : null;
  const networks = opts?.networks || [];
  const metrics = opts?.metrics || [];
  const byPlatform = Object.fromEntries(networks.map((n) => [n.platform, n]));
  const active = accounts.filter((a) => !a.status || a.status === 'active');
  const connected = [...new Set(active.map((a) => a.platform))];
  const canAdd = active.some((a) => plugCapable(byPlatform[a.platform]));
  const whyNot = options.loading
    ? 'Reading what your networks allow'
    : active.length === 0
      ? 'Connect an account first'
      : 'None of your connected networks allows a plug: see what each allows below';
  const reload = () => list.reload(true);
  return (
    <Panel
      flush
      title="Plugs"
      hint="When a post does well, add a comment under it or repost it from another account, by itself. Each plug runs once per post."
      actions={
        <>
          <button type="button" className="btn btn-sm" onClick={() => setLog('all')}>
            <Icon name="scroll-text" /> Run log
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={!canAdd}
            title={canAdd ? undefined : whyNot}
            onClick={() => setEditing('new')}
          >
            <Icon name="plus" /> New plug
          </button>
        </>
      }
    >
      {asking}
      <Load
        state={list}
        skeleton={<Skeleton rows={2} cols={2} />}
        isEmpty={(b) => !listOf(b).length}
        empty={
          <Empty icon="zap" title="No plug yet">
            {canAdd || options.error
              ? 'The classic one: when a post passes 100 likes in a day, add a comment with your link.'
              : `${whyNot}.`}
          </Empty>
        }
      >
        {(body) => (
          <List label="Plugs">
            {listOf(body).map((p) => {
              const paused = p.status === 'paused';
              return (
                <Item
                  key={p.id}
                  data-plug={p.id}
                  title={
                    <>
                      <NetworkMark id={p.platform} size={15} /> {p.name}{' '}
                      <StatusBadge status={paused ? 'paused' : 'active'} label={paused ? 'Paused' : 'On'} />
                    </>
                  }
                  lines={[
                    plugSentence(p, { metrics, repostName: handleOf(p.repost_account_handle, p.repost_account_name) }),
                    `${p.scope === 'post' ? 'Watches one post on' : 'Watches every post of'} ${networkLabel(p.platform)} ${handleOf(p.account_handle, p.account_name)}. ${
                      p.fired_count > 0
                        ? `Ran ${p.fired_count} ${p.fired_count === 1 ? 'time' : 'times'}, last ${fmt.ago(p.last_fired_at)}.`
                        : 'Has not run yet.'
                    }${p.failed_count > 0 ? ` ${p.failed_count} failed: see the run log.` : ''}`,
                  ]}
                  right={
                    <>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busy}
                        onClick={async () =>
                          (await run(
                            () => api.patch(`${SOCIAL}/plugs/${p.id}`, { status: paused ? 'active' : 'paused' }),
                            paused ? 'The plug is on.' : 'The plug is paused.',
                          )) && reload()
                        }
                      >
                        {paused ? 'Resume' : 'Pause'}
                      </button>
                      <button type="button" className="btn btn-sm" onClick={() => setLog(p)}>
                        Run log
                      </button>
                      <button type="button" className="btn btn-sm" onClick={() => setEditing(p)}>
                        Edit
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Delete the plug ${p.name}`}
                        disabled={busy}
                        onClick={async () => {
                          const yes = await confirm({
                            title: `Delete the plug "${p.name}"?`,
                            body: 'What it already did stays as it is.',
                            yes: 'Delete',
                            danger: true,
                          });
                          if (yes && (await run(() => api.del(`${SOCIAL}/plugs/${p.id}`), 'Deleted.'))) reload();
                        }}
                      >
                        <Icon name="trash-2" />
                      </button>
                    </>
                  }
                />
              );
            })}
          </List>
        )}
      </Load>
      {connected.length > 0 && networks.length > 0 && (
        <div className="sa-networks">
          <p className="muted">What your networks allow</p>
          <ul>
            {connected
              .map((id) => byPlatform[id])
              .filter(Boolean)
              .map((n) => {
                const { can, why } = plugAllows(n);
                return (
                  <li key={n.platform}>
                    <NetworkMark id={n.platform} size={14} />
                    <span>
                      <strong>{n.label}:</strong> {can} {why && <span className="muted">{why}</span>}
                    </span>
                  </li>
                );
              })}
          </ul>
        </div>
      )}
      {editing && (
        <PlugDialog
          plug={editing === 'new' ? null : editing}
          accounts={accounts}
          options={opts}
          onSave={async (body) => {
            await (editing === 'new' ? api.post(`${SOCIAL}/plugs`, body) : api.patch(`${SOCIAL}/plugs/${editing.id}`, body));
            reload();
          }}
          onClose={() => setEditing(null)}
        />
      )}
      {log && <RunLog plug={log === 'all' ? null : log} metrics={metrics} onClose={() => setLog(null)} />}
    </Panel>
  );
}
