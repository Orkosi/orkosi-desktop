/**
 * E-mail › Transactional kit: the ready-made e-mails an app sends by name: whether the product's app is connected,
 * each e-mail with the values it takes, how it reads in five languages, its own words, a test, and the request.
 * Routes (all /email-marketing/transactional, with ?app_id): GET /connection, GET /templates,
 * GET/POST /templates/:key/preview, PUT/DELETE /templates/:key, POST /templates/:key/test.
 */
import { useEffect, useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import {
  Badge,
  Copy,
  Facts,
  Load,
  Page,
  Panel,
  Rows,
  Skeleton,
  Table,
  Tabs,
  Toggle,
  fmt,
  useAct,
  useConfirm,
  useLoad,
} from '../../kit.jsx';
import { Note, Pick, Text, WithHub } from './_parts.jsx';
import { DeviceSwitch, MailFrame } from './_r2-send-frame.jsx';
import {
  KIT_LANGUAGES,
  REQUEST_TABS,
  connectionWords,
  curlExample,
  environmentName,
  exampleText,
  fetchExample,
  isCustomised,
  keyWords,
  startLanguage,
  templateAppExample,
  typeLabel,
  widgetWords,
} from './_kit-copy.js';
import { testSentence } from './_words.js';

const BASE = '/email-marketing/transactional';

export default function EmailKit() {
  const [key, setKey] = useState(null);
  const [title, setTitle] = useState(null);
  return (
    <Page
      title={key ? title?.label : undefined}
      hint={key ? title?.description : undefined}
      back={key ? { label: 'Transactional kit', onClick: () => setKey(null) } : undefined}
    >
      <WithHub>
        {(hub) => (
          <Kit
            hub={hub}
            opened={key}
            onOpen={(t) => {
              setTitle(t);
              setKey(t.key);
            }}
          />
        )}
      </WithHub>
    </Page>
  );
}

function Kit({ hub, opened, onOpen }) {
  const scope = { app_id: hub };
  const connection = useLoad(() => api.get(`${BASE}/connection`, scope), [hub]);
  const templates = useLoad(() => api.get(`${BASE}/templates`, scope), [hub]);
  if (opened)
    return (
      <Load state={templates}>
        {(body) => (
          <KitTemplate
            key={opened}
            template={listOf(body).find((t) => t.key === opened)}
            meta={body.meta || {}}
            connection={itemOf(connection.data)}
            scope={scope}
            reload={() => templates.reload(true)}
          />
        )}
      </Load>
    );
  return (
    <div className="ok-stack">
      <Load state={connection} skeleton={<Skeleton card height={220} />}>
        {(body) => {
          const c = itemOf(body) || {};
          const words = connectionWords(c);
          const widget = widgetWords(c.kit_widget);
          return (
            <>
              <Note tone={words.tone} title={words.title}>
                {words.detail}
              </Note>
              <Panel title="Your app">
                <Facts
                  items={[
                    ['From', c.from],
                    ['Address of the service', c.api_url && c.send_path ? `${c.api_url}${c.send_path}` : null],
                    ['Name of the app in a request', c.app_slug],
                    ['Last e-mail', fmt.ago(c.activity?.last_sent_at)],
                    [
                      'E-mail module',
                      widget && (
                        <Badge key="w" tone={widget.tone}>
                          {widget.label}
                        </Badge>
                      ),
                    ],
                    ...(c.environments || []).map((env) => {
                      const k = keyWords(env.key);
                      return [
                        environmentName(env.env),
                        <span key={env.env} className="em-badges">
                          {env.hostname} <Badge tone={k.tone}>{k.label}</Badge>
                        </span>,
                      ];
                    }),
                  ]}
                />
              </Panel>
            </>
          );
        }}
      </Load>
      <Panel title="Ready-made e-mails" hint="Your app sends one by its name with the values it needs." flush>
        <Load state={templates} skeleton={<Skeleton rows={5} cols={2} />}>
          {(body) => (
            <Rows
              items={listOf(body).map((t) => ({
                id: t.key,
                title: t.label,
                sub: t.when_to_use || t.description,
                icon: 'mail',
                right:
                  t.customisation?.enabled === false ? (
                    <Badge tone="warn">Off</Badge>
                  ) : isCustomised(t) ? (
                    <Badge tone="info">Your words</Badge>
                  ) : null,
                template: t,
              }))}
              onOpen={(row) => onOpen(row.template)}
              empty="No ready-made e-mail."
            />
          )}
        </Load>
      </Panel>
    </div>
  );
}

function KitTemplate({ template, meta, connection, scope, reload }) {
  const { product, origin, toast } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const stored = template.customisation || {};
  const [subject, setSubject] = useState(stored.subject_override || '');
  const [intro, setIntro] = useState(stored.intro_override || '');
  const [language, setLanguage] = useState(startLanguage(meta.language));
  const [device, setDevice] = useState('desktop');
  const [way, setWay] = useState('curl');
  const path = `${BASE}/templates/${seg(template.key)}`;
  const dirty = subject !== (stored.subject_override || '') || intro !== (stored.intro_override || '');
  const mayChange = meta.can_edit !== false;

  // what is typed is drawn a moment later, before it is saved
  const [draft, setDraft] = useState({ subject, intro });
  useEffect(() => {
    const timer = setTimeout(() => setDraft({ subject, intro }), 500);
    return () => clearTimeout(timer);
  }, [subject, intro]);
  const preview = useLoad(
    () =>
      dirty
        ? api.post(`${path}/preview`, { language, subject_override: subject, intro_override: intro }, scope)
        : api.get(`${path}/preview`, { ...scope, language }),
    [language, draft.subject, draft.intro, stored.updated_at],
  );
  // (a refused draft keeps the last picture: the words of the refusal go under the fields)
  const [last, setLast] = useState(null);
  const drawnMail = itemOf(preview.data);
  useEffect(() => {
    if (drawnMail) setLast(drawnMail);
  }, [drawnMail]);
  const mail = drawnMail || last;
  const defaults = mail?.defaults || {};

  const put = async (body, done) => {
    if (await run(() => api.put(path, body, scope), done)) reload();
  };
  const reset = async () => {
    const yes = await confirm({
      title: 'Go back to the ready-made words?',
      body: 'Your own subject and first sentence are removed, and the e-mail is on again.',
      yes: 'Go back',
      danger: true,
    });
    if (!yes || !(await run(() => api.del(path, scope, {}), 'Back to the ready-made words.'))) return;
    setSubject('');
    setIntro('');
    reload();
  };
  const test = async () => {
    const yes = await confirm({
      title: 'Send 1 test e-mail?',
      body: 'It goes to the address of your own account, with the example values.',
      yes: 'Send the test',
    });
    if (!yes) return;
    const out = itemOf(await run(() => api.post(`${path}/test`, { language }, scope)));
    if (out) toast(testSentence(out, 'your address'), 'ok');
  };

  const place = {
    origin: connection?.api_url || origin,
    path: connection?.send_path || meta.send_path,
    slug: connection?.app_slug || product?.slug,
    template,
  };
  const request = way === 'curl' ? curlExample(place) : way === 'js' ? fetchExample(place) : templateAppExample(place);
  return (
    <div className="ok-stack">
      {asking}
      {template.customisation?.enabled === false && (
        <Note tone="warn">This e-mail is off: your app gets a refusal when it asks for it.</Note>
      )}
      <div className="em-split">
        <Panel
          title="Your words"
          hint="Left empty, the ready-made words are used, in the language of the person."
          actions={
            <>
              {isCustomised(template) && (
                <button type="button" className="btn btn-sm" disabled={busy || !mayChange} onClick={reset}>
                  Reset
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={busy || !dirty || !mayChange}
                onClick={() =>
                  put({ subject_override: subject.trim() || null, intro_override: intro.trim() || null }, 'Your words are saved.')
                }
              >
                Save
              </button>
            </>
          }
        >
          <div className="ok-form">
            <Toggle
              label="Send this e-mail"
              hint="Off, nothing of this kind leaves for this product."
              checked={stored.enabled !== false}
              disabled={busy || !mayChange}
              onChange={(enabled) => put({ enabled }, enabled ? 'The e-mail is on.' : 'The e-mail is off.')}
            />
            <Text
              label="Subject"
              value={subject}
              onChange={setSubject}
              placeholder={defaults.subject || ''}
              maxLength={meta.limits?.max_subject_chars}
              disabled={!mayChange}
            />
            <Text
              label="First sentence"
              rows={3}
              value={intro}
              onChange={setIntro}
              placeholder={defaults.intro || ''}
              maxLength={meta.limits?.max_intro_chars}
              disabled={!mayChange}
              hint={
                template.merge_fields?.length
                  ? `You can use ${template.merge_fields.map((f) => `{{${f.name || f}}}`).join(', ')}.`
                  : undefined
              }
            />
            {!mayChange && <p className="muted">Only an owner or an admin can change these words.</p>}
            {preview.error && last && (
              <Note tone="bad" title="These words could not be drawn.">
                {preview.error.message}
              </Note>
            )}
          </div>
        </Panel>
        <Panel
          title="What the recipient sees"
          hint={preview.loading ? 'Drawing…' : 'Shown with example values, in your product’s brand.'}
          actions={
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy || dirty}
              title={dirty ? 'Save your words first' : ''}
              onClick={test}
            >
              Send me a test
            </button>
          }
        >
          <div className="r2-frame-bar">
            <Pick name="Language" value={language} onChange={setLanguage} options={KIT_LANGUAGES.map((l) => [l.code, l.name])} />
            <DeviceSwitch value={device} onChange={setDevice} />
          </div>
          {mail ? (
            <MailFrame
              title={`The ${template.label} e-mail as the recipient sees it`}
              subject={mail.subject}
              html={mail.html}
              device={device}
            />
          ) : (
            <Load state={preview} skeleton={<Skeleton height={560} />}>
              {() => null}
            </Load>
          )}
        </Panel>
      </div>
      <Panel title="The values it takes" flush>
        <Table
          label="The values it takes"
          rows={template.variables || []}
          keyOf={(v) => v.name}
          empty="This e-mail takes no value."
          cols={[
            { key: 'name', label: 'Name', mono: true },
            { key: 'type', label: 'What it is', render: (v) => `${typeLabel(v)}${v.required ? ', required' : ''}` },
            { key: 'description', label: 'What for' },
            { key: 'example', label: 'Example', render: (v) => <span className="em-cell">{exampleText(v.example)}</span> },
          ]}
        />
      </Panel>
      <Panel title="The request your app makes" actions={<Copy text={request} />}>
        <Tabs items={REQUEST_TABS} value={way} onChange={setWay} label="How to ask" />
        <pre className="em-code">{request}</pre>
        {template.link_must_be_own_host && (
          <p className="muted">
            A link in this e-mail must be an address of your own app
            {connection?.link_hosts?.length ? ` (${connection.link_hosts.join(', ')})` : ''}.
          </p>
        )}
      </Panel>
    </div>
  );
}
