/**
 * api-keys.jsx — API: the keys of the workspace (made here and shown once, paused, revoked), which of them may be the
 * one this app builds with, the keys Orkosi made for the products, and the product's automations (_automations.jsx).
 *
 *   GET    /api/organizations                         the workspaces; the one acted for holds the keys
 *   GET | POST /api/organizations/:orgId/api-keys     { name, description, scopes, expires_at, … } → { key }, once
 *   PATCH | DELETE /api/organizations/:orgId/api-keys/:id        { is_active }
 *   GET    /api/settings/api-keys/scopes              { scopes, creative: { open, scopes, terms, max_spend_cap_cents } }
 */
import { useEffect, useState } from 'react';
import { call } from '../../../desktop.js';
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Icon, Load, Out, Page, Panel, Skeleton, Table, Toggle, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Note, Snippet } from './_app.jsx';
import { Automations } from './_automations.jsx';
import { ApiCatalogue } from './_r2-integ-api-catalogue.jsx';
import { NewKey } from './_key-form.jsx';
import { isAppKey, managedOf, managedTitle, scopesOf, spendWords } from './_key-words.js';
import './integrations.css';

function What({ of, only, connected }) {
  const ours = managedOf(of);
  return (
    <>
      <div className="row">
        <strong>{ours ? managedTitle(of) : of.name}</strong>
        {!of.is_active && <Badge tone="warn">Disabled</Badge>}
        {isAppKey(of) &&
          (only && connected ? (
            <Badge tone="info">This computer</Badge>
          ) : (
            <Badge>{only ? 'The desktop app' : 'A computer with this app'}</Badge>
          ))}
      </div>
      <div className="muted mono">{of.key_display || (of.key_prefix ? `${of.key_prefix}...` : '')}</div>
      {of.description && !ours && <div className="muted">{of.description}</div>}
      {spendWords(of) && <div className="muted">{spendWords(of)}</div>}
    </>
  );
}

function Keys({ org }) {
  const path = `/organizations/${seg(org)}/api-keys`;
  const state = useLoad(() => api.get(path), [path]);
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [connected, setConnected] = useState(false); // whether this app holds a key of its own
  const [made, setMade] = useState('');
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    call('app:state').then(
      (s) => setConnected(s?.connected === true),
      () => {},
    );
  }, []);
  const keys = listOf(state.data);
  const apps = keys.filter(isAppKey);
  const only = apps.length === 1;
  const own = keys.filter((k) => !managedOf(k));
  const managed = keys.filter(managedOf);

  const turn = async (key, on) => {
    if (!on && isAppKey(key) && !(await confirm(askApp(key, 'Pause', 'until you switch it on again')))) return;
    if (await run(() => api.patch(`${path}/${seg(key.id)}`, { is_active: on }), on ? 'The key works again.' : 'The key is paused.'))
      state.reload(true);
  };
  const askApp = (key, yes, until) => ({
    title: only && connected ? `${yes} this computer's key?` : `${yes} the key of a computer with this app?`,
    body:
      only && connected
        ? `This is the key this app builds with. The Build place of this app will be disconnected ${until}. Your pages here stay signed in.`
        : `"${key.name}" is the key the Orkosi app builds with on that computer${connected ? ', and it may be this one: compare the name with this computer' : ''}. The Build place of the app there will be disconnected ${until}.`,
    yes: `${yes} the key`,
    danger: true,
  });
  const revoke = async (key) => {
    const ours = managedOf(key);
    const question = isAppKey(key)
      ? askApp(key, 'Revoke', 'until you connect it again')
      : ours
        ? {
            title: 'Revoke this product key?',
            body: `Orkosi made this key for ${managedTitle(key)}. The site uses it to run its AI features. Revoking it stops those features.`,
            yes: 'Revoke key',
            danger: true,
          }
        : {
            title: 'Revoke API key?',
            body: `"${key.name}" stops working at once and anything still using it is refused. This cannot be undone. Create a new key if you need access again.`,
            yes: 'Revoke key',
            danger: true,
          };
    if ((await confirm(question)) && (await run(() => api.del(`${path}/${seg(key.id)}`), 'API key revoked.'))) state.reload(true);
  };
  const cols = (ours) => [
    { key: 'name', label: 'Key', render: (k) => <What of={k} only={only} connected={connected} /> },
    ...(ours
      ? []
      : [
          {
            key: 'scopes',
            label: 'May do',
            render: (k) => {
              const scopes = scopesOf(k);
              return scopes ? <span title={scopes.join(', ')}>{`${scopes.length} ${scopes.length === 1 ? 'thing' : 'things'}`}</span> : '';
            },
          },
        ]),
    {
      key: 'used',
      label: 'Used',
      render: (k) => (
        <>
          {k.last_used_at ? fmt.ago(k.last_used_at) : k.last_used_at === null ? 'Never' : ''}
          {k.expires_at && <div className="muted">Expires {fmt.date(k.expires_at)}</div>}
        </>
      ),
    },
    {
      key: 'do',
      label: '',
      align: 'right',
      render: (k) => (
        <div className="row end">
          {(!ours || !k.is_active) && (
            <Toggle
              label={<span className="in-hidden">{k.name} works</span>}
              checked={k.is_active}
              disabled={busy}
              onChange={(on) => turn(k, on)}
            />
          )}
          <button type="button" className="btn btn-sm" aria-label={`Revoke ${k.name}`} disabled={busy} onClick={() => revoke(k)}>
            Revoke
          </button>
        </div>
      ),
    },
  ];
  return (
    <>
      {asking}
      {adding && (
        <NewKey
          path={path}
          onClose={() => setAdding(false)}
          onMade={(key) => {
            setAdding(false);
            setMade(key);
            state.reload(true);
          }}
        />
      )}
      {made && (
        <Panel title="Your new key">
          <Note tone="warn" icon="key-round">
            Copy this key now. It is not shown again.
          </Note>
          <Snippet text={made} label="Copy the key" />
          <div className="row">
            <button type="button" className="btn btn-sm" onClick={() => setMade('')}>
              I stored the key
            </button>
          </div>
        </Panel>
      )}
      <Panel
        title="Your keys"
        hint="A key belongs to your workspace, carries only the permissions you choose and can be revoked at any time."
        actions={
          <button type="button" className="btn btn-sm btn-primary" onClick={() => setAdding(true)}>
            <Icon name="plus" /> Create key
          </button>
        }
      >
        <Load state={state} skeleton={<Skeleton rows={3} cols={4} />}>
          {() => <Table label="Your keys" rows={own} cols={cols(false)} empty="No API keys configured yet." />}
        </Load>
      </Panel>
      {managed.length > 0 && (
        <Panel
          title="Keys Orkosi made for your products"
          hint="Each product's site uses its key to run its AI features. Revoking one stops those features."
        >
          <Table label="Keys Orkosi made for your products" rows={managed} cols={cols(true)} />
        </Panel>
      )}
    </>
  );
}

export default function ApiKeysPage() {
  const { me, origin, go } = useOrkosi();
  const orgs = useLoad(() => api.get('/organizations'), []);
  return (
    <Page
      title="API"
      hint="Use Orkosi from your own code or your AI assistant."
      actions={
        <div className="row">
          <Out href={`${origin}/docs/public-api`}>Read the API docs</Out>
          <Out href={`${origin}/api/v1/public/openapi.json`}>Open the OpenAPI document</Out>
        </div>
      }
    >
      <Note
        action={
          <button type="button" className="btn btn-sm" onClick={() => go('settings:channels')}>
            Connect an assistant
          </button>
        }
      >
        Using Claude or ChatGPT? Connect it with one sign-in instead of pasting a key.
      </Note>
      <Load state={orgs} skeleton={<Skeleton rows={3} cols={4} />}>
        {(body) => {
          const all = listOf(body, 'organizations');
          const org = all.find((o) => o.id === itemOf(me)?.active_tenant_id) || all[0];
          return org ? <Keys org={org.id} /> : <Note tone="warn">No workspace found. API keys belong to a workspace.</Note>;
        }}
      </Load>
      <ApiCatalogue />
      <Automations />
    </Page>
  );
}
