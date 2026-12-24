/**
 * _provider.jsx: the "Your own provider" tab of E-mail › Sending (the website's Settings › Email provider page): the
 * person's own e-mail service for everything the workspace sends. A key or a password is written here and never
 * shown back: the route answers a masked form of it, and that is what is shown.
 * Routes: GET/PUT/PATCH/DELETE /settings/email, POST /settings/email/test, POST /settings/email/verify-domain.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Facts, Icon, Load, Panel, Toggle, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { DnsTable, Note, Pick, Text } from './_parts.jsx';
import { providerState } from './_r2-send-model.js';

const PROVIDERS = {
  ses: ['Amazon SES (your AWS account)', 'IAM access key with ses:SendEmail. Verify your domain in SES or use "Verify domain" below.'],
  sendgrid: ['SendGrid', 'API key with Mail Send permission. Verify the sender domain in SendGrid.'],
  smtp: ['SMTP server', 'Google Workspace, Postmark, Mailgun, your own server: host, port and login.'],
  resend: ['Resend', 'API key from resend.com. Verify the sender domain there.'],
};
/** The keys of each service: `[name, words, example, secret]`. */
const KEYS = {
  ses: [
    ['access_key_id', 'Access key ID', 'AKIA…', false],
    ['secret_access_key', 'Secret access key', '', true],
    ['region', 'Region', 'eu-west-1', false],
  ],
  sendgrid: [['api_key', 'API key', '', true]],
  resend: [['api_key', 'API key', '', true]],
  smtp: [
    ['host', 'Host', 'smtp.example.com', false],
    ['port', 'Port', '587', false],
    ['username', 'User name', '', false],
    ['password', 'Password', '', true],
  ],
};

/** The workspace's own provider: what is in use now and the form that sets or changes it. A form's width, not a page's. */
export function Provider() {
  const state = useLoad(() => api.get('/settings/email'), []);
  return (
    <div className="r2-narrow">
      <Load state={state}>
        {(body) => {
          const data = itemOf(body) || {};
          return <ProviderForm key={data.config?.provider || 'none'} data={data} reload={() => state.reload(true)} />;
        }}
      </Load>
    </div>
  );
}

function ProviderForm({ data, reload }) {
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const config = data.config;
  const kinds = (data.providers || []).map((p) => p.kind).filter((k) => PROVIDERS[k]);
  const [form, setForm] = useState(() => ({
    provider: config?.provider || kinds[0] || 'ses',
    from_email: config?.from_email || '',
    from_name: config?.from_name || '',
    reply_to: config?.reply_to || '',
  }));
  const [keys, setKeys] = useState({});
  const [secure, setSecure] = useState(null);
  const [domain, setDomain] = useState(null);
  const mayChange = data.can_manage !== false;
  const same = config?.provider === form.provider;
  const hints = same ? config.credentials || {} : {};
  const set = (key) => (value) => setForm((was) => ({ ...was, [key]: value }));
  // a service not saved yet needs its keys; a saved one keeps the ones left empty
  const missing = !same && KEYS[form.provider].some(([name]) => name !== 'port' && name !== 'region' && !keys[name]?.trim());

  const save = async () => {
    const credentials = {};
    for (const [name] of KEYS[form.provider])
      if (keys[name]?.trim()) credentials[name] = name === 'port' ? Number(keys[name]) : keys[name].trim();
    if (form.provider === 'smtp' && secure !== null) credentials.secure = secure;
    const body = {
      provider: form.provider,
      from_email: form.from_email.trim(),
      from_name: form.from_name.trim() || null,
      reply_to: form.reply_to.trim() || null,
      ...(Object.keys(credentials).length ? { credentials } : {}),
    };
    if (!(await run(() => api.put('/settings/email', body), 'Saved. Send a test to be sure it works.'))) return;
    setKeys({}); // what was typed is not kept on the page once Orkosi has it
    reload();
  };
  const test = async () => {
    const yes = await confirm({
      title: 'Send 1 test e-mail?',
      body: 'It goes to the address of your own account, through this provider.',
      yes: 'Send the test',
    });
    if (!yes) return;
    try {
      const out = itemOf(await api.post('/settings/email/test', {}));
      toast(out?.to ? `Test sent to ${out.to}.` : 'Test sent. It can take a minute to arrive.', 'ok');
    } catch (err) {
      // (the provider's own reason is kept with the settings; the answer itself carries it only as data)
      const now = itemOf(await api.get('/settings/email').catch(() => null))?.config;
      toast(now?.last_test_ok === false && now.last_error ? now.last_error : err.message);
    }
    reload();
  };
  const verify = async () => {
    const out = itemOf(await run(() => api.post('/settings/email/verify-domain', {})));
    if (out) setDomain(out);
  };
  const remove = async () => {
    const yes = await confirm({
      title: 'Remove your e-mail provider?',
      body: 'Its keys are erased here. Your e-mails go through Orkosi again.',
      yes: 'Remove provider',
      danger: true,
    });
    if (yes && (await run(() => api.del('/settings/email'), 'Provider removed.'))) reload();
  };

  return (
    <div className="ok-stack">
      {asking}
      {!mayChange && <Note tone="info">Only an owner or an admin of the workspace can change this.</Note>}
      <Panel
        title="In use now"
        actions={
          <>
            {(() => {
              const standing = providerState(config);
              return (
                <Badge tone={standing.tone} status={standing.status}>
                  {standing.words}
                </Badge>
              );
            })()}
            {config && mayChange && (
              <>
                <button type="button" className="btn btn-sm" disabled={busy} onClick={test}>
                  <Icon name="send" /> Send a test
                </button>
                {config.provider === 'ses' && (
                  <button type="button" className="btn btn-sm" disabled={busy} onClick={verify}>
                    Verify domain
                  </button>
                )}
                <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={remove}>
                  Remove
                </button>
              </>
            )}
          </>
        }
      >
        <Facts
          items={[
            ['E-mails go through', config?.enabled ? PROVIDERS[config.provider]?.[0] || fmt.words(config.provider) : 'Orkosi'],
            ['From', config?.enabled ? config.from_email : data.platform_fallback?.from_email],
            ['From name', config?.enabled ? config.from_name : null],
            ['Answers go to', config?.enabled ? config.reply_to : null],
            [
              'Last test',
              config?.last_test_at && (
                <span key="t" className="em-badges">
                  <Badge tone={config.last_test_ok ? 'ok' : 'bad'}>{config.last_test_ok ? 'Arrived' : 'Failed'}</Badge>{' '}
                  {fmt.ago(config.last_test_at)}
                </span>
              ),
            ],
          ]}
        />
        {(!config || !config.enabled) && data.platform_fallback?.note && <p className="muted">{data.platform_fallback.note}</p>}
        {config?.last_error && <Note tone="bad">{config.last_error}</Note>}
        {config && (
          <Toggle
            label="Use this provider"
            hint="Off, your e-mails go through Orkosi and the keys are kept."
            checked={config.enabled}
            disabled={busy || !mayChange}
            onChange={(enabled) => run(() => api.patch('/settings/email', { enabled }), 'Saved.').then((out) => out && reload())}
          />
        )}
      </Panel>
      {domain && (
        <Panel title={`Records of ${domain.domain}`} hint={domain.note} flush>
          {domain.verified ? <p className="ok-none">The domain is verified.</p> : <DnsTable records={domain.dnsRecords || []} />}
        </Panel>
      )}
      <Panel title={config ? 'Change it' : 'Use your own provider'}>
        <form
          className="ok-form"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <Pick
            label="Provider"
            hint={PROVIDERS[form.provider][1]}
            value={form.provider}
            disabled={!mayChange}
            onChange={(provider) => {
              set('provider')(provider);
              setKeys({});
              setSecure(null);
            }}
            options={(kinds.length ? kinds : Object.keys(PROVIDERS)).map((kind) => [kind, PROVIDERS[kind][0]])}
          />
          <div className="ok-form-row">
            {KEYS[form.provider].map(([name, words, example, secret]) => (
              <Text
                key={`${form.provider}-${name}`}
                label={words}
                type={secret ? 'password' : 'text'}
                autoComplete={secret ? 'new-password' : 'off'}
                spellCheck={false}
                disabled={!mayChange}
                value={keys[name] || ''}
                onChange={(value) => setKeys((was) => ({ ...was, [name]: value }))}
                placeholder={hints[name] ? String(hints[name]) : secret && same ? '••••••••' : example}
                hint={same ? 'Leave it blank to keep the one saved.' : undefined}
              />
            ))}
          </div>
          {form.provider === 'smtp' && (
            <Toggle
              label="Encrypted from the first byte (port 465)"
              checked={secure ?? Boolean(hints.secure)}
              disabled={!mayChange}
              onChange={setSecure}
            />
          )}
          <div className="ok-form-row">
            <Text
              label="From address"
              type="email"
              value={form.from_email}
              onChange={set('from_email')}
              disabled={!mayChange}
              placeholder="support@yourdomain.com"
            />
            <Text label="From name" value={form.from_name} onChange={set('from_name')} disabled={!mayChange} placeholder="Your product" />
          </div>
          <Text
            label="Answers go to"
            type="email"
            value={form.reply_to}
            onChange={set('reply_to')}
            disabled={!mayChange}
            hint="Left empty, they go to the From address."
          />
          <div className="row end">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!mayChange || busy || missing || !/^\S+@\S+\.\S+$/.test(form.from_email.trim())}
            >
              Save provider
            </button>
          </div>
        </form>
      </Panel>
    </div>
  );
}
