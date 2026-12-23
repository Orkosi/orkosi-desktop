/**
 * _social-compose-plugs.jsx: the plugs of the post being written: "when this post reaches 100 likes within a day,
 * add this comment". What each network allows comes from GET /marketing/social/plugs/options; the plugs are kept
 * with the draft (`[{ platform, body, form }]`) and saved once the post exists (POST /plugs, _social-compose.jsx).
 * A plug can only be written for a selected network that allows one; the others are named with their reason. A
 * plug whose network was unticked afterwards is flagged: it is not saved.
 */
import { useState } from 'react';
import { NetworkMark } from '../../NetworkMark.jsx';
import { api, itemOf } from '../../api.js';
import { Icon, Skeleton, useLoad } from '../../kit.jsx';
import { FormModal } from './_parts.jsx';
import {
  PLUG_ACTIONS,
  actionUnavailableReason,
  defaultAction,
  plugBody,
  plugCapable,
  plugFormProblem,
  plugSentence,
  plugUnavailableReason,
  repostCandidates,
} from './_social-compose-rules.js';
import { platformLabel } from './_social-platforms.js';

const SOCIAL = '/marketing/social';
const accountName = (a) => (a ? a.display_name || a.handle || `Account ${a.id}` : '');

/** The window over the page where one plug is written or changed. */
function PlugModal({ start, platforms, options, accounts, watchedAccountOf, onSave, onClose }) {
  const byPlatform = Object.fromEntries((options?.networks || []).map((n) => [n.platform, n]));
  const capable = platforms.filter((id) => plugCapable(byPlatform[id]));
  const fields = (v) => {
    const option = byPlatform[v.platform];
    const actions = PLUG_ACTIONS.filter((a) => !actionUnavailableReason(option, a.value));
    const reposters = repostCandidates(accounts, v.platform, watchedAccountOf?.(v.platform));
    return [
      { key: 'platform', label: 'Network', type: 'select', options: capable.map((id) => ({ id, label: platformLabel(id) })) },
      {
        key: 'metric',
        label: 'What is counted',
        type: 'select',
        options: (options?.metrics || []).map((m) => ({ id: m.id, label: m.label })),
      },
      { key: 'threshold', label: 'The number to reach', type: 'number', min: 1, required: true },
      { key: 'windowValue', label: 'Within', type: 'number', min: 1, required: true },
      {
        key: 'windowUnit',
        label: 'Hours or days',
        type: 'select',
        options: [
          { id: 'hours', label: 'hours' },
          { id: 'days', label: 'days' },
        ],
      },
      {
        key: 'action',
        label: 'What happens',
        type: 'select',
        options: actions.length
          ? actions.map((a) => ({ id: a.value, label: a.label }))
          : [{ id: '', label: 'Nothing this network allows' }],
      },
      v.action === 'comment' && {
        key: 'commentText',
        label: 'The comment',
        type: 'area',
        rows: 3,
        hint: option?.comment_max_chars ? `At most ${option.comment_max_chars} characters on ${option.label}.` : undefined,
      },
      v.action === 'repost' && {
        key: 'repostAccountId',
        label: 'Reposted from',
        type: 'select',
        options: reposters.length
          ? reposters.map((a) => ({ id: String(a.id), label: accountName(a) }))
          : [{ id: '', label: 'No other account on this network' }],
      },
    ];
  };
  return (
    <FormModal
      title={start ? 'Change the plug' : 'Add a plug'}
      hint="A comment or a repost that follows by itself once this post does well on that network."
      yes={start ? 'Save' : 'Add'}
      start={
        start || {
          platform: capable[0] || '',
          metric: options?.metrics?.[0]?.id || 'likes',
          threshold: '100',
          windowValue: '1',
          windowUnit: 'days',
          action: defaultAction(byPlatform[capable[0]]),
          commentText: '',
          repostAccountId: '',
        }
      }
      fields={fields}
      onClose={onClose}
      onSave={(_values, raw) => {
        const form = { ...raw, threshold: String(raw.threshold ?? ''), windowValue: String(raw.windowValue ?? '') };
        const problem = plugFormProblem(form, byPlatform[form.platform], { maxWindowHours: options?.max_window_hours || 720 });
        if (problem) throw new Error(problem);
        onSave({ platform: form.platform, body: plugBody(form), form });
      }}
    />
  );
}

export function Plugs({ plugs, onPlugs, platforms, accounts, watchedAccountOf }) {
  const options = useLoad(() => api.get(`${SOCIAL}/plugs/options`), []);
  const [editing, setEditing] = useState(null); // an index, or 'new'
  const table = itemOf(options.data);
  const byPlatform = Object.fromEntries((table?.networks || []).map((n) => [n.platform, n]));
  const canAdd = platforms.some((id) => plugCapable(byPlatform[id]));
  const refused = platforms.filter((id) => !plugCapable(byPlatform[id]));
  const nameOf = (id) => accountName(accounts.find((a) => Number(a.id) === Number(id)));
  return (
    <div className="sc-block" aria-label="Plugs">
      <div className="sc-block-head">
        <div>
          <h3>Plugs</h3>
          <p className="muted">A comment or a repost that follows by itself once this post does well.</p>
        </div>
        <button type="button" className="btn btn-sm" disabled={!canAdd} onClick={() => setEditing('new')}>
          <Icon name="zap" /> Add a plug
        </button>
      </div>
      {options.loading && options.data === undefined && <Skeleton lines={1} />}
      {options.error && (
        <p className="cm-note is-warn" role="status">
          What your networks allow could not be read.{' '}
          <button type="button" className="sc-link" onClick={() => options.reload()}>
            Try again
          </button>
        </p>
      )}
      {table && !canAdd && platforms.length > 0 && (
        <ul className="sc-lines">
          {refused.map((id) => (
            <li key={id}>
              <strong>{platformLabel(id)}</strong>: {plugUnavailableReason(byPlatform[id])}
            </li>
          ))}
        </ul>
      )}
      {plugs.length > 0 && (
        <ul className="sc-media-list" aria-label="Plugs of this post">
          {plugs.map((plug, index) => {
            const dropped = !platforms.includes(plug.platform);
            return (
              <li key={`${plug.platform}-${index}`} className="sc-media-row">
                <span className="sc-media-words">
                  <span className="sc-preview-head">
                    <NetworkMark id={plug.platform} size={14} /> {platformLabel(plug.platform)}
                  </span>
                  <span className="muted sc-help">
                    {plugSentence(plug.body, { metrics: table?.metrics || [], repostName: nameOf(plug.body.repost_account_id) })}
                  </span>
                  {dropped && (
                    <span className="sc-problems">{platformLabel(plug.platform)} is no longer selected: this plug will not be saved.</span>
                  )}
                </span>
                <span className="sc-media-acts">
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Change the ${platformLabel(plug.platform)} plug`}
                    disabled={dropped}
                    onClick={() => setEditing(index)}
                  >
                    <Icon name="pencil" />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Remove the ${platformLabel(plug.platform)} plug`}
                    onClick={() => onPlugs((cur) => cur.filter((_, i) => i !== index))}
                  >
                    <Icon name="trash-2" />
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {editing !== null && table && (
        <PlugModal
          start={editing === 'new' ? null : plugs[editing]?.form}
          platforms={platforms}
          options={table}
          accounts={accounts}
          watchedAccountOf={watchedAccountOf}
          onSave={(entry) => onPlugs((cur) => (editing === 'new' ? [...cur, entry] : cur.map((p, i) => (i === editing ? entry : p))))}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
