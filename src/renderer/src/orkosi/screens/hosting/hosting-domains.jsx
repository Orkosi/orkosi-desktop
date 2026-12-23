/**
 * hosting-domains.jsx — the addresses of the product and every way to give it one: a domain the person has, one the
 * workspace bought, a new one, or one moved here from another registrar.
 *
 *   GET /api/apps/:appId/domains   { data, meta: { address, entitlement, redirect_to_primary, setup_fee_cents } }
 *   and the routes of _domains-connected, _domains-names, _domains-own, _domains-buy and _domains-transfer
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Load, Out, Page, Panel, Tabs, useLoad } from '../../kit.jsx';
import { Btn, Note, WithApp, useAgain, useCanManage } from './_parts.jsx';
import { Connect, ConnectedDomain } from './_domains-connected.jsx';
import { Names } from './_domains-names.jsx';
import { OwnDomains } from './_domains-own.jsx';
import { Buy } from './_domains-buy.jsx';
import { Transfer } from './_domains-transfer.jsx';

const TABS = [
  { id: 'here', label: 'Addresses' },
  { id: 'get', label: 'Get a domain' },
  { id: 'transfer', label: 'Transfer a domain' },
];

function Addresses({ app, state, onConnect }) {
  const { go } = useOrkosi();
  const can = useCanManage();
  return (
    <Load state={state}>
      {(body) => {
        const rows = listOf(body);
        const { address, entitlement: plan } = body.meta || {};
        return (
          <>
            <Panel title="Your product answers at">
              <div className="ho-bar">
                {address?.url ? (
                  <Out href={address.url}>{address.hostname}</Out>
                ) : (
                  <span className="muted">It has no address yet. It gets one with its first version.</span>
                )}
                {address && (
                  <Badge tone={address.own_domain ? 'ok' : 'muted'}>{address.own_domain ? 'Your own domain' : 'Orkosi address'}</Badge>
                )}
              </div>
            </Panel>
            <Panel
              title="Custom domains"
              hint={`Connect a domain you own. HTTPS is set up and renewed by itself.${plan?.limit ? ` ${plan.used} of ${plan.limit} used.` : ''}`}
              flush={!rows.length}
              actions={
                can &&
                plan?.allowed !== false && (
                  <Btn icon="plus" kind="btn-primary" onClick={onConnect}>
                    Connect a domain
                  </Btn>
                )
              }
            >
              {plan?.allowed === false && (
                <Note tone="warn">
                  <p>{plan.reason || 'Your plan has no custom domain.'}</p>
                  {plan.upgrade_name && (
                    <p>
                      <button type="button" className="ok-out" onClick={() => go('plan')}>
                        See the {plan.upgrade_name} plan
                      </button>
                    </p>
                  )}
                </Note>
              )}
              {rows.length ? (
                <div className="ok-stack">
                  {rows.map((d) => (
                    <ConnectedDomain
                      key={d.id}
                      app={app}
                      domain={d}
                      redirect={body.meta?.redirect_to_primary}
                      onChange={() => state.reload(true)}
                    />
                  ))}
                </div>
              ) : (
                <Empty icon="globe" title="No domain of your own yet">
                  Connect one you own, or get one under Get a domain.
                </Empty>
              )}
            </Panel>
            <Names app={app} onChange={() => state.reload(true)} />
          </>
        );
      }}
    </Load>
  );
}

function Domains({ app }) {
  const { params, toast } = useOrkosi();
  const [bought, setBought] = useState(0); // the list of owned domains is read again after a purchase
  const [tab, setTab] = useState(TABS.some((t) => t.id === params?.tab) ? params.tab : 'here');
  const [connecting, setConnecting] = useState(false);
  const state = useLoad(() => api.get(`${app.own}/domains`), [app.id]);
  useAgain(
    state.reload,
    30_000,
    listOf(state.data).some((d) => ['pending_verification', 'verifying', 'verified', 'removing'].includes(d.status)),
  );
  return (
    <Page hint="The addresses people open your product at.">
      <Tabs items={TABS} value={tab} onChange={setTab} label="Domains" />
      {connecting && <Connect app={app} meta={state.data?.meta} onClose={() => setConnecting(false)} onDone={() => state.reload(true)} />}
      {tab === 'here' && <Addresses app={app} state={state} onConnect={() => setConnecting(true)} />}
      {tab === 'get' && (
        <>
          <OwnDomains key={`own-${bought}`} app={app} onChange={() => state.reload(true)} />
          <Buy
            app={app}
            onBought={(said) => {
              toast(said, 'ok');
              setBought((n) => n + 1);
              state.reload(true);
            }}
          />
        </>
      )}
      {tab === 'transfer' && <Transfer app={app} />}
    </Page>
  );
}

export default function HostingDomainsScreen() {
  return <WithApp>{(app) => <Domains key={app.id} app={app} />}</WithApp>;
}
