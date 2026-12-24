/**
 * E-mail › Templates: two shelves on one page, as the website lays them out: your own templates, then the ready-made
 * designs. Every card shows its e-mail as a small paper (the drawing the server makes, GET …/preview, scaled down),
 * and "Look" opens it at the width of a computer or a phone. The drawing is shown only inside a frame that runs no
 * script and reaches nothing of the app (_r2-send-frame.jsx); its HTML is never put into the page as markup, and a
 * drawing without HTML is read as text (_parts.jsx). Use, change, copy, remove; one written for you, or
 * made from a picture (_template-makers.jsx); changing one is in _template-editor.jsx.
 * Routes: GET/POST /email-marketing/templates, GET …/starters, GET …/starters/:key/preview, POST …/starters/:key/copy,
 * GET …/:id/preview, POST …/:id/duplicate, DELETE …/:id, POST /email-marketing/campaigns.
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Modal, Page, SearchBox, Skeleton, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { MailText, Pick, htmlToText } from './_parts.jsx';
import { FromPicture, WriteForMe } from './_template-makers.jsx';
import TemplateEditor from './_template-editor.jsx';
import { paperWords } from './r2-mail-model.js';
import { MailFrame } from './_r2-send-frame.jsx';
import './r2-mail.css';

const ORIGIN = {
  saved: 'Yours',
  starter: 'From a ready-made one',
  campaign: 'From a campaign',
  picture: 'From a picture',
  ai: 'Written by Orkosi',
};
const previewPath = (t) => `/email-marketing/templates/${t.key ? `starters/${seg(t.key)}` : seg(t.id)}/preview`;

export default function EmailTemplates() {
  const { product, go, toast } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [reading, setReading] = useState(null);
  const [editing, setEditing] = useState(null);
  const [writing, setWriting] = useState(null); // 'words' | 'picture'
  const scope = { product_slug: product?.slug };
  const own = useLoad(() => api.get('/email-marketing/templates', { limit: 100 }), []);
  const starters = useLoad(() => api.get('/email-marketing/templates/starters', scope), [product?.slug]);
  const categories = own.data?.meta?.categories || starters.data?.meta?.categories || [];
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
    const out = itemOf(
      await run(() => api.post(path, {}, scope), t.key ? `"${t.name}" is in your templates.` : `A copy of "${t.name}" was added.`),
    );
    if (!out) return;
    own.reload(true);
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

  const card = (t) => (
    <article key={t.key || t.id} className="em-card" aria-label={t.name}>
      <Paper template={t} scope={scope} />
      <h3>{t.name}</h3>
      <span className="em-badges">
        {t.category && <Badge>{nameOf(t.category)}</Badge>}
        {!t.key && <Badge tone="info">{ORIGIN[t.origin] || ORIGIN.saved}</Badge>}
      </span>
      <p className="muted">{t.description || (t.subject ? `Subject: ${t.subject}` : 'No description yet')}</p>
      <div className="row">
        <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => use(t)}>
          <Icon name="send" /> Use
        </button>
        {!t.key && (
          <button type="button" className="btn btn-sm" aria-label={`Change ${t.name}`} onClick={() => setEditing(t.id)}>
            <Icon name="pencil" /> Change
          </button>
        )}
        <button type="button" className="btn btn-sm" aria-label={`Look at ${t.name}`} onClick={() => setReading(t)}>
          <Icon name="eye" /> Look
        </button>
        <button type="button" className="btn btn-sm btn-ghost" aria-label={`Copy ${t.name}`} disabled={busy} onClick={() => copy(t)}>
          <Icon name="copy" /> {t.key ? 'Save to my templates' : 'Duplicate'}
        </button>
        {!t.key && (
          <button type="button" className="btn btn-sm btn-ghost" aria-label={`Remove ${t.name}`} disabled={busy} onClick={() => remove(t)}>
            <Icon name="trash-2" /> Remove
          </button>
        )}
      </div>
    </article>
  );
  const shelf = (state, rows, empty) => (
    <Load state={state} skeleton={<Skeleton tiles={3} />}>
      {() => (rows.length ? <div className="em-cards rm-cards">{rows.map(card)}</div> : empty)}
    </Load>
  );
  const ownRows = listOf(own.data).filter(matches);
  const starterRows = listOf(starters.data).filter(matches);
  const narrowed = Boolean(q || category);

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
      {reading && (
        <Look
          template={reading}
          scope={scope}
          onClose={() => setReading(null)}
          onUse={() => {
            const t = reading;
            setReading(null);
            use(t);
          }}
        />
      )}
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
      <div className="ok-stack">
        <div className="em-bar">
          <SearchBox value={q} onChange={setQ} placeholder="Search templates" />
          <Pick
            name="Kind"
            value={category}
            onChange={setCategory}
            options={[['', 'Every kind'], ...categories.map((c) => [c.id, c.label])]}
          />
        </div>
        <section className="rm-shelf" aria-labelledby="rm-shelf-own">
          <header>
            <h2 id="rm-shelf-own">Your templates</h2>
            <p className="muted">Saved from a campaign, copied from a design, made from a picture, written here or written for you.</p>
          </header>
          {shelf(
            own,
            ownRows,
            narrowed ? (
              <p className="ok-none muted">No template of yours matches.</p>
            ) : (
              <Empty
                icon="layout-template"
                title="No template of your own yet"
                action={
                  <button type="button" className="btn btn-primary" disabled={busy} onClick={make}>
                    New template
                  </button>
                }
              >
                Save a ready-made design below to change it, keep a campaign as a template, let Orkosi write one, or start an empty one.
              </Empty>
            ),
          )}
        </section>
        <section className="rm-shelf" aria-labelledby="rm-shelf-ready">
          <header>
            <h2 id="rm-shelf-ready">Ready-made designs</h2>
            <p className="muted">Written and laid out already, in your brand. Use one as it is, or save a copy and make it yours.</p>
          </header>
          {shelf(starters, starterRows, <p className="ok-none muted">No ready-made design of this kind.</p>)}
        </section>
      </div>
    </Page>
  );
}

/**
 * The e-mail of a template, small: the server's own drawing of it, scaled down inside a frame that runs no script and
 * reaches nothing of the app (the same frame as the kit's preview); when the drawing has no HTML, its subject and
 * first words.
 */
function Paper({ template, scope }) {
  const state = useLoad(() => api.get(previewPath(template), scope), [template.key || template.id]);
  const mail = itemOf(state.data);
  const words = mail ? paperWords(String(mail.text || '').trim() || htmlToText(mail.html)) : '';
  const drawn = Boolean(mail?.html);
  // (a frame takes a moment to draw its document: until it has, the card is still loading and shows its skeleton)
  const [shown, setShown] = useState('');
  const waiting = (state.data === undefined && !state.error) || (drawn && shown !== mail.html);
  return (
    <div className={`rm-paper${drawn ? ' is-drawn' : ''}`} aria-hidden="true" data-state={waiting ? 'loading' : 'ready'}>
      {state.error ? (
        <span>The picture of this e-mail could not be drawn.</span>
      ) : drawn ? (
        <>
          {waiting && <Skeleton lines={3} />}
          <iframe
            title=""
            tabIndex={-1}
            sandbox=""
            srcDoc={mail.html}
            onLoad={() => setShown(mail.html)}
            className={`rm-paper-frame${waiting ? ' is-waiting' : ''}`}
            data-testid="template-thumb"
          />
        </>
      ) : mail ? (
        <>
          <strong>{mail.subject || template.subject}</strong>
          <p>{words || 'This e-mail has no words in it.'}</p>
        </>
      ) : (
        <Skeleton lines={3} />
      )}
    </div>
  );
}

/** The full look of one template, at the width of a computer or a phone, and the way to use it. */
function Look({ template, scope, onClose, onUse }) {
  const [device, setDevice] = useState('computer');
  const state = useLoad(() => api.get(previewPath(template), scope), [template.key || template.id]);
  const mail = itemOf(state.data) || {};
  return (
    <Modal
      title={template.name}
      hint={
        mail.subject ? `Subject: ${mail.subject}. Drawn in your brand, for a sample contact.` : 'Drawn in your brand, for a sample contact.'
      }
      wide
      onClose={onClose}
      footer={
        <div className="row between">
          <div className="ok-tabs" role="tablist" aria-label="Screen size">
            {[
              ['computer', 'Computer', 'monitor'],
              ['phone', 'Phone', 'smartphone'],
            ].map(([id, label, icon]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={device === id}
                className={device === id ? 'is-on' : ''}
                onClick={() => setDevice(id)}
              >
                <Icon name={icon} /> {label}
              </button>
            ))}
          </div>
          <div className="row">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Close
            </button>
            <button type="button" className="btn btn-primary" onClick={onUse}>
              <Icon name="send" /> Use in a campaign
            </button>
          </div>
        </div>
      }
    >
      <div className={`rm-look is-${device}`}>
        <Load state={state} skeleton={<Skeleton lines={6} />}>
          {(body) => {
            const drawn = itemOf(body) || {};
            return drawn.html ? (
              <MailFrame
                title={`${template.name}, as the recipient gets it`}
                subject={drawn.subject}
                html={drawn.html}
                device={device === 'phone' ? 'phone' : 'desktop'}
              />
            ) : (
              <MailText from={drawn.from} subject={drawn.subject} text={drawn.text} html={drawn.html} />
            );
          }}
        </Load>
      </div>
    </Modal>
  );
}
