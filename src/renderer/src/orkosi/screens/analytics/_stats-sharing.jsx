/**
 * _stats-sharing.jsx — who gets the numbers without opening them here: e-mail reports and alerts to people of the
 * workspace, and view-only links for someone without an account. A link's address is shown once, when it is made.
 *
 *   PUT    /api/customer-apps/:appId/insights/stats/settings/reports/:kind { enabled, recipients, threshold? }
 *   POST   /api/customer-apps/:appId/insights/stats/settings/links { name, password? }      answers the address once
 *   DELETE /api/customer-apps/:appId/insights/stats/settings/links/:id
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Copy, Field, Icon, Modal, Panel, Toggle, fmt, useConfirm } from '../../kit.jsx';

const REPORTS = {
  weekly: { label: 'Weekly report', hint: 'Every Monday: last week against the week before.' },
  monthly: { label: 'Monthly report', hint: 'On the 1st: last month against the month before.' },
  spike: {
    label: 'Traffic spike alert',
    hint: 'When more visitors than this are on the site within 30 minutes.',
    unit: 'current visitors',
  },
  drop: {
    label: 'Traffic drop alert',
    hint: 'When a site that usually has visitors gets fewer than this in 24 hours.',
    unit: 'visitors in 24 hours',
  },
};

function Report({ path, report, people, save, busy }) {
  const { label, hint, unit } = REPORTS[report.kind];
  const [threshold, setThreshold] = useState(report.threshold ?? '');
  const put = (part) => {
    const next = { enabled: report.enabled, recipients: report.recipients, ...part };
    if (unit) next.threshold = Math.max(1, Math.round(Number(threshold)) || 1);
    return save(() => api.put(`${path}/reports/${report.kind}`, next));
  };
  // (a report nobody receives is not on: the last person leaving switches it off)
  const choose = (person, on) => {
    const recipients = on ? [...report.recipients, person] : report.recipients.filter((r) => r !== person);
    put({ recipients, enabled: report.enabled && recipients.length > 0 });
  };
  const nobody = !report.recipients.length;
  return (
    <section className="an-sub" aria-label={label}>
      <Toggle
        label={label}
        hint={hint}
        checked={report.enabled}
        disabled={busy || (!report.enabled && nobody)}
        onChange={(enabled) => put({ enabled })}
      />
      {unit && (
        <div className="an-bar">
          <input
            className="input an-count"
            type="number"
            min={1}
            max={1000000}
            aria-label={`${label}: threshold`}
            value={threshold}
            disabled={busy}
            onChange={(e) => setThreshold(e.target.value)}
          />
          <span className="muted">{unit}</span>
          {String(threshold) !== String(report.threshold ?? '') && Number(threshold) > 0 && (
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => put({})}>
              Save
            </button>
          )}
        </div>
      )}
      <div className="an-checks" role="group" aria-label={`${label}: who receives it`}>
        {people.map((person) => (
          <label key={person}>
            <input
              type="checkbox"
              checked={report.recipients.includes(person)}
              disabled={busy}
              onChange={(e) => choose(person, e.target.checked)}
            />
            {person}
          </label>
        ))}
      </div>
      {!report.enabled && nobody && people.length > 0 && <p className="muted">Choose who receives it, then switch it on.</p>}
      {report.last_sent_at && <p className="muted">Last sent {fmt.time(report.last_sent_at)}</p>}
    </section>
  );
}

export function Reports({ path, settings, save, busy }) {
  const people = settings.allowed_recipients || [];
  return (
    <Panel title="Email reports and alerts" hint="Sent to members of this workspace only">
      <div className="an-stack">
        {!people.length && <p className="muted">Invite someone to this workspace to send them a report.</p>}
        {(settings.reports || [])
          .filter((r) => REPORTS[r.kind])
          .map((r) => (
            <Report key={r.kind} path={path} report={r} people={people} save={save} busy={busy} />
          ))}
      </div>
    </Panel>
  );
}

function NewLink({ path, least, save, busy, onClose, onMade }) {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const tooShort = password.length > 0 && password.length < least;
  const make = async () => {
    const out = await save(() => api.post(`${path}/links`, { name: name.trim(), ...(password ? { password } : {}) }), null);
    if (!out) return;
    onMade(itemOf(out));
    onClose();
  };
  return (
    <Modal
      title="Share the Overview"
      hint="Anyone with the address sees visitors, pages, sources, locations, devices, goals and funnels. Never revenue, sessions, people or settings."
      yes="Create link"
      busy={busy}
      disabled={!name.trim() || tooShort}
      onClose={onClose}
      onSubmit={make}
    >
      <div className="ok-form">
        <Field label="Name" hint="Who it is for, so you know which one to delete later.">
          <input
            className="input"
            value={name}
            maxLength={120}
            placeholder="Investors"
            autoFocus
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label="Password (optional)" error={tooShort && `The password needs at least ${least} characters.`}>
          <input
            className="input"
            type="password"
            autoComplete="new-password"
            value={password}
            maxLength={200}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
      </div>
    </Modal>
  );
}

export function Links({ path, settings, save, busy }) {
  const { origin } = useOrkosi();
  const [making, setMaking] = useState(false);
  const [fresh, setFresh] = useState(null);
  const [confirm, asking] = useConfirm();
  const links = settings.links || [];
  const remove = async (link) => {
    const yes = await confirm({
      title: `Delete the link ${link.name}?`,
      body: 'Whoever has it can no longer open the numbers.',
      yes: 'Delete',
      danger: true,
    });
    if (yes && (await save(() => api.del(`${path}/links/${link.id}`), 'The link is closed.')) && fresh?.id === link.id) setFresh(null);
  };
  const address = fresh && `${origin}/analytics-share/${fresh.token}`;
  return (
    <Panel
      title="Shared links"
      hint="A view-only Overview for someone without an account"
      actions={
        <button type="button" className="btn btn-sm" onClick={() => setMaking(true)}>
          <Icon name="plus" /> New link
        </button>
      }
    >
      <div className="an-stack">
        {fresh && (
          <div className="an-fresh" role="status">
            <span>Your link is ready. Copy it now: it is not shown again.</span>
            <code>{address}</code>
            <div>
              <Copy text={address} />
            </div>
          </div>
        )}
        {links.length ? (
          <ul className="ok-rows">
            {links.map((l) => (
              <li key={l.id}>
                <div className="ok-row">
                  <span className="ok-row-words">
                    <span className="ok-row-title">
                      {l.name} {l.has_password && <Badge>Password</Badge>}
                    </span>
                    <span className="muted">
                      Ends in {l.token_hint}, {l.last_used_at ? `last opened ${fmt.date(l.last_used_at)}` : 'never opened'}
                    </span>
                  </span>
                  <span className="ok-row-right">
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={busy}
                      aria-label={`Delete link ${l.name}`}
                      onClick={() => remove(l)}
                    >
                      <Icon name="trash-2" size={13} />
                    </button>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">No link yet. Nobody outside this workspace sees these numbers.</p>
        )}
      </div>
      {making && (
        <NewLink
          path={path}
          least={settings.limits?.password_min || 8}
          save={save}
          busy={busy}
          onClose={() => setMaking(false)}
          onMade={setFresh}
        />
      )}
      {asking}
    </Panel>
  );
}
