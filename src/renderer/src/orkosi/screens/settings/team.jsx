/**
 * Settings › Team: who is in the workspace, what each may do, and who is invited. The roles and who may change them
 * are the server's: what it refuses is said in its words.
 * Routes: GET /organizations/:id/members, PATCH and DELETE /organizations/:id/members/:userId,
 * GET and POST /organizations/:id/invites, DELETE /organizations/:id/invites/:inviteId.
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Field, Load, Modal, Page, Panel, Picture, Stats, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { teamTiles } from './r2-acct-settings.js';
import { Pick, Setting, plural } from './_parts.jsx';

const ROLES = {
  owner: ['Owner', 'Everything, including billing and deleting products'],
  admin: ['Admin', 'Full access: settings, domains, publishing and the team'],
  member: ['Member', 'Works on the product: tasks, edits and builds'],
  viewer: ['Viewer', 'Read only: sees everything, changes nothing'],
};
const INVITABLE = ['admin', 'member', 'viewer'];
const roleWord = (role) => ROLES[role]?.[0] || fmt.words(role);
const nameOf = (m) => m.display_name || m.username || m.email;

export default function Team() {
  const { me } = useOrkosi();
  const id = me?.active_tenant_id;
  const [inviting, setInviting] = useState(false);
  const state = useLoad(() => api.get(`/organizations/${seg(id)}/members`), [id], { skip: !id });
  const invites = useLoad(() => api.get(`/organizations/${seg(id)}/invites`), [id], { skip: !id });
  const members = listOf(state.data, 'members');
  // the role in this workspace is the one on the person's own row, not the one of their account
  const mine = members.find((m) => String(m.user_id) === String(me?.id))?.role;
  const manages = mine === 'owner' || mine === 'admin';
  const read = () => {
    state.reload(true);
    invites.reload(true);
  };
  const tiles = teamTiles(members, listOf(invites.data, 'invites'));
  return (
    <Page
      narrow
      actions={
        manages && (
          <button type="button" className="btn btn-primary" onClick={() => setInviting(true)}>
            Invite someone
          </button>
        )
      }
    >
      {state.data && invites.data && (
        <Stats
          items={[
            { label: 'Members', value: fmt.num(tiles.members), hint: plural(tiles.owners, 'owner') },
            { label: 'Pending invitations', value: fmt.num(tiles.pending), hint: tiles.pending ? 'waiting for an answer' : 'none open' },
          ]}
        />
      )}
      <Panel title="Members" hint={members.length ? `${plural(members.length, 'person', 'people')} in this workspace.` : undefined}>
        <Load state={state}>
          {() => members.map((m) => <Member key={m.user_id} member={m} members={members} me={me} mine={mine} org={id} onChanged={read} />)}
        </Load>
      </Panel>
      <Invites state={invites} org={id} manages={manages} onChanged={read} />
      <Panel title="What each role may do">
        {Object.entries(ROLES).map(([role, [words, hint]]) => (
          <Setting key={role} label={words} hint={hint} />
        ))}
      </Panel>
      {inviting && (
        <Invite
          org={id}
          onClose={() => setInviting(false)}
          onSent={() => {
            setInviting(false);
            read();
          }}
        />
      )}
    </Page>
  );
}

/** Why a member cannot be touched here; '' when they can. */
function lockOf(member, { self, mine, owners }) {
  if (self) return 'You';
  if (member.role !== 'owner') return '';
  if (mine !== 'owner') return 'Only an owner can change an owner.';
  return owners <= 1 ? 'A workspace keeps at least one owner.' : '';
}

function Member({ member, members, me, mine, org, onChanged }) {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const name = nameOf(member);
  const self = String(member.user_id) === String(me?.id);
  const lock = lockOf(member, { self, mine, owners: members.filter((m) => m.role === 'owner').length });
  const manages = mine === 'owner' || mine === 'admin';
  const path = `/organizations/${seg(org)}/members/${seg(member.user_id)}`;
  const options = (mine === 'owner' ? ['owner', ...INVITABLE] : INVITABLE).map((r) => [r, roleWord(r)]);
  const change = async (role) => {
    const yes =
      role !== 'owner' ||
      (await confirm({
        title: `Make ${name} an owner?`,
        body: 'An owner can do everything, including billing, deleting products and removing you.',
        yes: 'Make owner',
      }));
    if (
      yes &&
      (await run(() => api.patch(path, { role }).then(() => true), `${name} is ${roleWord(role).toLowerCase()} now.`)) !== undefined
    )
      onChanged();
  };
  const remove = async () => {
    const yes = await confirm({
      title: `Remove ${name} from the workspace?`,
      body: 'They lose access to its products at once. What they made stays.',
      yes: 'Remove',
      danger: true,
    });
    if (yes && (await run(() => api.del(path).then(() => true), `${name} is removed.`)) !== undefined) onChanged();
  };
  return (
    <div className="st-row">
      {asking}
      <div className="st-face">
        <Picture src={member.avatar_url} size={32} fallback={name.slice(0, 1).toUpperCase()} />
        <div className="st-words">
          <span>{self ? `${name} (you)` : name}</span>
          <span className="muted">
            {member.email}, since {fmt.date(member.created_at)}
          </span>
        </div>
      </div>
      <div className="st-control">
        {manages && !lock ? (
          <>
            <Pick value={member.role} label={`Role of ${name}`} options={options} disabled={busy} onChange={change} />
            <button type="button" className="btn btn-sm btn-ghost" disabled={busy} aria-label={`Remove ${name}`} onClick={remove}>
              Remove
            </button>
          </>
        ) : (
          <span title={self ? undefined : lock || undefined}>
            <Badge tone={member.role === 'owner' ? 'info' : 'muted'}>{roleWord(member.role)}</Badge>
          </span>
        )}
      </div>
    </div>
  );
}

function Invites({ state, org, manages, onChanged }) {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const rows = listOf(state.data, 'invites').filter((i) => i.status === 'pending');
  const cancel = async (row) => {
    const yes = await confirm({
      title: `Cancel the invitation of ${row.email}?`,
      body: 'The link in their e-mail stops working.',
      yes: 'Cancel invitation',
      danger: true,
    });
    if (
      yes &&
      (await run(() => api.del(`/organizations/${seg(org)}/invites/${seg(row.id)}`).then(() => true), 'The invitation is cancelled.')) !==
        undefined
    )
      onChanged();
  };
  if (state.data && !rows.length) return null;
  return (
    <Panel title="Invited">
      {asking}
      <Load state={state}>
        {() =>
          rows.map((row) => {
            const over = row.expires_at && new Date(row.expires_at) < new Date();
            return (
              <Setting
                key={row.id}
                label={row.email}
                hint={[
                  roleWord(row.role),
                  row.invited_by_name && `invited by ${row.invited_by_name}`,
                  row.expires_at && `${over ? 'expired' : 'open until'} ${fmt.date(row.expires_at)}`,
                ]
                  .filter(Boolean)
                  .join(', ')}
              >
                {over && <Badge tone="warn">Expired</Badge>}
                {manages && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busy}
                    aria-label={`Cancel the invitation of ${row.email}`}
                    onClick={() => cancel(row)}
                  >
                    Cancel
                  </button>
                )}
              </Setting>
            );
          })
        }
      </Load>
    </Panel>
  );
}

function Invite({ org, onSent, onClose }) {
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('member');
  const send = async () => {
    const out = itemOf(await run(() => api.post(`/organizations/${seg(org)}/invites`, { email: email.trim(), role })));
    if (!out) return;
    const reached = !('email_delivery' in out) || ['sent', 'queued'].includes(out.email_delivery);
    if (!reached) toast(`${email.trim()} is invited, but the e-mail was not sent.`);
    else toast(`The invitation is on its way to ${email.trim()}.`, 'ok');
    onSent();
  };
  return (
    <Modal
      title="Invite someone"
      hint="They get an e-mail with a link that works for a few days."
      yes="Send invitation"
      busy={busy}
      disabled={!/^\S+@\S+\.\S+$/.test(email.trim())}
      onSubmit={send}
      onClose={onClose}
    >
      <Field label="E-mail">
        <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Field label="Role" hint={ROLES[role][1]}>
        <Pick value={role} label="Role" options={INVITABLE.map((r) => [r, roleWord(r)])} onChange={setRole} />
      </Field>
    </Modal>
  );
}
