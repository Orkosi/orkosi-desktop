/**
 * E-mail › Templates: your own and the ready-made ones: read, start a campaign from one, copy, change, remove, and
 * have one made (_template-makers.jsx). Changing one is in _template-editor.jsx.
 * Routes: GET/POST /email-marketing/templates, GET …/starters, GET …/starters/:key/preview, POST …/starters/:key/copy,
 * GET …/:id/preview, POST …/:id/duplicate, DELETE …/:id, POST /email-marketing/campaigns.
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Modal, Page, SearchBox, Tabs, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { MailText, Pick } from './_parts.jsx';
import { FromPicture, WriteForMe } from './_template-makers.jsx';
import TemplateEditor from './_template-editor.jsx';

const ORIGIN = {
  saved: 'Yours',
  starter: 'From a ready-made one',
  campaign: 'From a campaign',
  picture: 'From a picture',
  ai: 'Written by Orkosi',
};

export default function EmailTemplates() {
  const { product, go, toast } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [tab, setTab] = useState('own');
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [reading, setReading] = useState(null);
  const [editing, setEditing] = useState(null);
  const [writing, setWriting] = useState(null); // 'words' | 'picture'
  const scope = { product_slug: product?.slug };
  const own = useLoad(() => api.get('/email-marketing/templates', { limit: 100 }), []);
  const starters = useLoad(() => api.get('/email-marketing/templates/starters', scope), [product?.slug]);
  const categories = own.data?.meta?.categories || [];
  const nameOf = (id) => categories.find((c) => c.id === id)?.label || fmt.words(id);

  if (editing)
    return (
      <TemplateEditor
        id={editing}
        onBack={() => {
          setEditing(null);
          own.reload(true);
        }}
      />
    );

  const matches = (t) =>
    (!category || t.category === category) &&
    (!q || `${t.name} ${t.subject} ${t.description || ''}`.toLowerCase().includes(q.trim().toLowerCase()));
  const make = async () => {
    const body = {
      name: 'Untitled template',
      subject: 'Your subject',
      body_format: 'markdown',
      body_source: '# Hello {{first_name|there}}\n\nWrite your message here.',
    };
    const out = itemOf(await run(() => api.post('/email-marketing/templates', body)));
    if (out?.id) setEditing(out.id);
  };
  const copy = async (t) => {
    const path = t.key ? `/email-marketing/templates/starters/${seg(t.key)}/copy` : `/email-marketing/templates/${seg(t.id)}/duplicate`;
    const out = itemOf(await run(() => api.post(path, {}, scope), 'Copied to your templates.'));
    if (!out) return;
    own.reload(true);
    setTab('own');
  };
  const use = async (t) => {
    const from = t.key ? { starter_key: t.key } : { template_id: Number(t.id) || t.id };
    const out = itemOf(
      await run(() => api.post('/email-marketing/campaigns', { name: t.name, audience_scope: 'product', ...from }, scope)),
    );
    if (out?.id) go('email-campaigns', { campaign: out.id });
  };
  const remove = async (t) => {
    const yes = await confirm({
      title: 'Remove this template?',
      body: `"${t.name}" is removed from your templates. Campaigns already started from it are not changed.`,
      yes: 'Remove template',
      danger: true,
    });
    if (yes && (await run(() => api.del(`/email-marketing/templates/${seg(t.id)}`), 'Template removed.'))) own.reload(true);
  };

  const state = tab === 'own' ? own : starters;
  return (
    <Page
      actions={
        <>
          <button type="button" className="btn" onClick={() => setWriting('picture')}>
            <Icon name="image-plus" /> From a picture
          </button>
          <button type="button" className="btn" onClick={() => setWriting('words')}>
            <Icon name="sparkles" /> Write one for me
          </button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={make}>
            <Icon name="plus" /> New template
          </button>
        </>
      }
    >
      {asking}
      {reading && <Read template={reading} scope={scope} onClose={() => setReading(null)} />}
      {writing === 'picture' && (
        <FromPicture
          scope={scope}
          onClose={() => setWriting(null)}
          onMade={(id) => {
            setWriting(null);
            setEditing(id);
          }}
        />
      )}
      {writing === 'words' && (
        <WriteForMe
          categories={categories}
          scope={scope}
          onClose={() => setWriting(null)}
          onMade={(out) => {
            setWriting(null);
            own.reload(true);
            toast('The template is written.', 'ok');
            if (out?.template?.id) setEditing(out.template.id);
          }}
        />
      )}
      <Tabs
        items={[
          { id: 'own', label: 'Your templates', count: own.data ? listOf(own.data).length : null },
          { id: 'ready', label: 'Ready-made', count: starters.data ? listOf(starters.data).length : null },
        ]}
        value={tab}
        onChange={setTab}
        label="Which templates"
      />
      <div className="em-bar">
        <SearchBox value={q} onChange={setQ} placeholder="Search templates" />
        <Pick
          name="Kind"
          value={category}
          onChange={setCategory}
          options={[['', 'Every kind'], ...categories.map((c) => [c.id, c.label])]}
        />
      </div>
      <Load
        state={state}
        isEmpty={(body) => !listOf(body).length}
        empty={
          <Empty
            icon="layout-list"
            title="No template of your own yet"
            action={
              <button type="button" className="btn btn-primary" onClick={() => setTab('ready')}>
                See the ready-made ones
              </button>
            }
          >
            Keep an e-mail you send often, or copy a ready-made one and change its words.
          </Empty>
        }
      >
        {(body) => {
          const rows = listOf(body).filter(matches);
          if (!rows.length) return <p className="ok-none muted">No template matches.</p>;
          return (
            <div className="em-cards">
              {rows.map((t) => (
                <article key={t.key || t.id} className="em-card" aria-label={t.name}>
                  <h3>{t.name}</h3>
                  <span className="em-badges">
                    {t.category && <Badge>{nameOf(t.category)}</Badge>}
                    {t.origin && t.origin !== 'saved' && <Badge tone="info">{ORIGIN[t.origin] || fmt.words(t.origin)}</Badge>}
                  </span>
                  <p className="muted">{t.description || t.subject}</p>
                  <div className="row">
                    <button type="button" className="btn btn-sm" disabled={busy} onClick={() => use(t)}>
                      Use it
                    </button>
                    <button type="button" className="icon-btn" aria-label={`Read ${t.name}`} title="Read it" onClick={() => setReading(t)}>
                      <Icon name="eye" />
                    </button>
                    {!t.key && (
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Change ${t.name}`}
                        title="Change it"
                        onClick={() => setEditing(t.id)}
                      >
                        <Icon name="pencil" />
                      </button>
                    )}
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Copy ${t.name}`}
                      title={t.key ? 'Copy it to your templates' : 'Make a copy'}
                      disabled={busy}
                      onClick={() => copy(t)}
                    >
                      <Icon name="copy" />
                    </button>
                    {!t.key && (
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Remove ${t.name}`}
                        title="Remove it"
                        disabled={busy}
                        onClick={() => remove(t)}
                      >
                        <Icon name="trash-2" />
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          );
        }}
      </Load>
    </Page>
  );
}

function Read({ template, scope, onClose }) {
  const path = template.key ? `starters/${seg(template.key)}` : seg(template.id);
  const state = useLoad(() => api.get(`/email-marketing/templates/${path}/preview`, scope), [path]);
  return (
    <Modal title={template.name} hint="As text, with the name of an example person." wide onClose={onClose}>
      <Load state={state}>
        {(body) => {
          const mail = itemOf(body) || {};
          return <MailText subject={mail.subject} text={mail.text} html={mail.html} />;
        }}
      </Load>
    </Modal>
  );
}
