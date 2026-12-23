/**
 * _template-editor.jsx: one template: its name, its subject and its source, beside how it reads as text while it is
 * written. The website's drawing board is not here: the source (plain writing or HTML) is what is edited.
 * Routes: GET/PATCH /email-marketing/templates/:id, POST /email-marketing/templates/render, POST …/convert.
 */
import { useEffect, useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { Load, Page, Panel, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { MailText, Pick, Text } from './_parts.jsx';
import { BodyField } from './_body-field.jsx';
import { MERGE_FIELDS } from './_words.js';

export default function TemplateEditor({ id, onBack }) {
  const state = useLoad(() => api.get(`/email-marketing/templates/${seg(id)}`), [id]);
  const all = useLoad(() => api.get('/email-marketing/templates', { limit: 1 }), []);
  const template = itemOf(state.data);
  if (!template)
    return (
      <Page title="Template" hint="" back={{ label: 'Templates', onClick: onBack }}>
        <Load state={state}>{() => null}</Load>
      </Page>
    );
  return <Editor key={template.id} template={template} meta={all.data?.meta || {}} onBack={onBack} />;
}

function Editor({ template, meta, onBack }) {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [form, setForm] = useState(() => {
    const html = template.body_format === 'html' || (!template.body_source && Boolean(template.body_html));
    return {
      name: template.name || '',
      subject: template.subject || '',
      preheader: template.preheader || '',
      category: template.category || '',
      body_style: template.body_style || '',
      format: html ? 'html' : 'markdown',
      body: (html ? template.body_html : template.body_source) || '',
    };
  });
  const [kept, setKept] = useState(() => JSON.stringify(form));
  const changed = JSON.stringify(form) !== kept;
  const set = (key) => (value) => setForm((was) => ({ ...was, [key]: value }));
  const html = form.format === 'html';
  const content = html
    ? { body_format: 'html', body_html: form.body }
    : { body_format: 'markdown', body_source: form.body, ...(form.body_style ? { body_style: form.body_style } : {}) };

  // the text beside the source follows a moment after the person stops writing
  const [settled, setSettled] = useState(form);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(form), 600);
    return () => clearTimeout(timer);
  }, [form]);
  const preview = useLoad(
    () => api.post('/email-marketing/templates/render', { subject: form.subject, preheader: form.preheader, ...content }),
    [JSON.stringify(settled)],
    { skip: !settled.body.trim() },
  );

  const save = async () => {
    const body = { name: form.name.trim(), subject: form.subject, preheader: form.preheader, ...content };
    if (form.category) body.category = form.category;
    if (await run(() => api.patch(`/email-marketing/templates/${seg(template.id)}`, body), 'Template saved.'))
      setKept(JSON.stringify(form));
  };
  const convert = async () => {
    const yes = await confirm({
      title: 'Turn the HTML into plain writing?',
      body: 'The words, titles, links and pictures are kept. A layout drawn by hand is not. Nothing is saved until you save it.',
      yes: 'Turn it',
    });
    if (!yes) return;
    const out = itemOf(await run(() => api.post('/email-marketing/templates/convert', { body_html: form.body })));
    if (out) setForm((was) => ({ ...was, format: 'markdown', body: out.body_source || '' }));
  };
  const leave = async () => {
    if (
      !changed ||
      (await confirm({ title: 'Leave without saving?', body: 'What you changed in this template is lost.', yes: 'Leave', danger: true }))
    )
      onBack();
  };
  return (
    <Page
      title={form.name || 'Template'}
      hint="A template sends nothing. Start a campaign from it when it is ready."
      back={{ label: 'Templates', onClick: leave }}
      actions={
        <button type="button" className="btn btn-primary" disabled={busy || !changed || !form.name.trim()} onClick={save}>
          Save
        </button>
      }
    >
      {asking}
      <div className="em-split">
        <Panel
          title="The template"
          actions={
            html && (
              <button type="button" className="btn btn-sm" disabled={busy || !form.body.trim()} onClick={convert}>
                Turn into plain writing
              </button>
            )
          }
        >
          <div className="ok-form">
            <Text label="Name" value={form.name} onChange={set('name')} />
            <Text label="Subject" value={form.subject} onChange={set('subject')} />
            <Text
              label="Preview text"
              hint="The line shown after the subject in an inbox."
              value={form.preheader}
              onChange={set('preheader')}
            />
            <div className="ok-form-row">
              <Pick
                label="Kind"
                value={form.category}
                onChange={set('category')}
                options={[...(form.category ? [] : [['', 'None']]), ...(meta.categories || []).map((c) => [c.id, c.label])]}
              />
              {!html && listOf(meta.styles).length > 0 && (
                <Pick
                  label="Look"
                  value={form.body_style}
                  onChange={set('body_style')}
                  options={[...(form.body_style ? [] : [['', 'As it is']]), ...meta.styles.map((s) => [s.id, s.label])]}
                />
              )}
            </div>
            <BodyField
              html={html}
              label={html ? 'Its HTML' : 'Its words'}
              hint={
                html
                  ? 'The source of the e-mail. It is not run here: the text beside it is read out of it.'
                  : `# makes a title, **bold**, - a list. A link alone on its line becomes a button. You can use ${MERGE_FIELDS.map((f) => `{{${f}}}`).join(', ')}.`
              }
              rows={20}
              value={form.body}
              onChange={set('body')}
            />
          </div>
        </Panel>
        <Panel
          title="How it reads"
          hint="As text, with the name of an example person. The colours and the pictures are in the e-mail itself."
        >
          {settled.body.trim() ? (
            <Load state={preview}>
              {(body) => {
                const mail = itemOf(body) || {};
                return <MailText subject={mail.subject} text={mail.text} html={mail.html} />;
              }}
            </Load>
          ) : (
            <p className="ok-none muted">Write something to read it here.</p>
          )}
        </Panel>
      </div>
    </Page>
  );
}
