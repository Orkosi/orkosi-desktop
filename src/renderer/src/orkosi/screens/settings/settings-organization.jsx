/**
 * Settings › Organization: the workspace's name and address name, its defaults (auto-scaling, time zone, website) and
 * leaving it. Only the three defaults the page shows are sent: the rest of the workspace's record is Orkosi's.
 * Routes: GET /organizations, PATCH /organizations/:id, GET/PATCH /organizations/:id/settings,
 * POST /organizations/:id/leave.
 */
import { useMemo, useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Copy, Empty, Field, Load, Page, Panel, Toggle, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Setting, leaveSession, plural, timeZone } from './_parts.jsx';

export default function Organization() {
  const { me } = useOrkosi();
  const active = me?.active_tenant_id || me?.tenant_id;
  const state = useLoad(async () => {
    const all = listOf(await api.get('/organizations'), 'organizations');
    const org = all.find((o) => o.id === active) || all[0] || null;
    if (!org) return { org: null };
    const settings = itemOf(await api.get(`/organizations/${seg(org.id)}/settings`))?.settings || {};
    return { org, settings };
  }, [active]);
  return (
    <Page narrow>
      <Load
        state={state}
        isEmpty={(d) => !d.org}
        empty={
          <Empty icon="building" title="No organization found">
            Contact an admin to create one.
          </Empty>
        }
      >
        {({ org, settings }) => (
          <>
            <Details org={org} reload={() => state.reload(true)} />
            <Defaults org={org} settings={settings} reload={() => state.reload(true)} />
            <Leave org={org} />
          </>
        )}
      </Load>
    </Page>
  );
}

function Details({ org, reload }) {
  const { reloadMe } = useOrkosi();
  const { run, busy } = useAct();
  const [name, setName] = useState(org.name || '');
  const [slug, setSlug] = useState(org.slug || '');
  const same = name.trim() === (org.name || '') && slug.trim() === (org.slug || '');
  const save = async () => {
    if (await run(() => api.patch(`/organizations/${seg(org.id)}`, { name: name.trim(), slug: slug.trim() }), 'Organization updated.'))
      await Promise.all([reload(), reloadMe()]);
  };
  return (
    <Panel title="Organization details">
      <form
        className="ok-form"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="ok-form-row">
          <Field label="Organization name" hint="The name your team sees.">
            <input className="input" name="org_name" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Short name" hint="Small letters, numbers and dashes. It is used in addresses.">
            <input className="input" name="org_slug" value={slug} onChange={(e) => setSlug(e.target.value)} />
          </Field>
        </div>
        <div className="row between">
          <span className="muted">
            {fmt.date(org.created_at) ? `Created ${fmt.date(org.created_at)}. ` : ''}
            {org.member_count ? `${plural(org.member_count, 'member')}.` : ''}
          </span>
          <span className="row">
            <Copy text={org.id} label="Copy its id" />
            <button type="submit" className="btn btn-primary" disabled={busy || !name.trim() || same}>
              Save organization
            </button>
          </span>
        </div>
      </form>
    </Panel>
  );
}

function Defaults({ org, settings, reload }) {
  const { run, busy } = useAct();
  const [scaling, setScaling] = useState(Boolean(settings.allow_auto_scaling));
  const [zone, setZone] = useState(settings.timezone || '');
  const [site, setSite] = useState(settings.website || '');
  const zones = useMemo(() => {
    const all = Intl.supportedValuesOf?.('timeZone') || [];
    return [...new Set([settings.timezone, timeZone(), ...all, 'UTC'].filter(Boolean))].sort();
  }, [settings.timezone]);
  const save = async () => {
    const next = { allow_auto_scaling: scaling, ...(zone ? { timezone: zone } : {}), website: site.trim() };
    if (await run(() => api.patch(`/organizations/${seg(org.id)}/settings`, { settings: next }), 'Workspace settings updated.')) reload();
  };
  return (
    <Panel title="Workspace settings">
      <div className="ok-stack">
        <Toggle
          checked={scaling}
          onChange={setScaling}
          label="Allow agent auto-scaling"
          hint="Orkosi adjusts how many agents work at once to the amount of work."
        />
        <div className="ok-form-row">
          <Field label="Default time zone" hint="Used for schedules and reports.">
            <select className="input select" name="timezone" value={zone} onChange={(e) => setZone(e.target.value)}>
              {!settings.timezone && <option value="">Not chosen</option>}
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Company website">
            <input
              className="input"
              name="website"
              value={site}
              placeholder="https://example.com"
              onChange={(e) => setSite(e.target.value)}
            />
          </Field>
        </div>
        <div className="row end">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>
            Save workspace settings
          </button>
        </div>
      </div>
    </Panel>
  );
}

function Leave({ org }) {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const leave = async () => {
    const yes = await confirm({
      title: `Leave ${org.name || 'this workspace'}?`,
      body: 'You lose access to its products, tasks and settings, and you sign in again. A teammate with the admin role can invite you back.',
      yes: 'Leave workspace',
      danger: true,
    });
    // (leaving ends every session of the account, this one too)
    if (yes && (await run(() => api.post(`/organizations/${seg(org.id)}/leave`, {}), `You left ${org.name || 'the workspace'}.`)))
      leaveSession();
  };
  return (
    <Panel title="Leave workspace">
      {asking}
      <Setting
        label="Leave this workspace"
        hint="Your account stays; you lose access to this workspace. The only owner must transfer ownership first."
      >
        <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={leave}>
          Leave workspace
        </button>
      </Setting>
    </Panel>
  );
}
