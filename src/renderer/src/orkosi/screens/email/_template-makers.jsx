/**
 * _template-makers.jsx: the two ways a template is made for the person: written from a sentence (charged, so it asks
 * first), and put around a picture of their computer.
 * Routes: GET/POST /email-marketing/templates/generate, POST /email-marketing/images, POST …/templates/from-picture.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Modal, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { FileButton, Pick, Text, count } from './_parts.jsx';

export function WriteForMe({ categories, scope, onClose, onMade }) {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [brief, setBrief] = useState('');
  const [category, setCategory] = useState('');
  const price = useLoad(() => api.get('/email-marketing/templates/generate', scope), [scope.product_slug]);
  const credits = itemOf(price.data)?.estimate_credits;
  const write = async () => {
    const yes = await confirm({
      title: 'Write this template?',
      body: credits
        ? `It costs about ${count(credits, 'credit', 'credits')}. Nothing is sent to anyone.`
        : 'It is charged in credits. Nothing is sent to anyone.',
      yes: 'Write it',
    });
    if (!yes) return;
    const body = { ...(brief.trim() ? { brief: brief.trim() } : {}), ...(category ? { category } : {}) };
    const out = itemOf(await run(() => api.post('/email-marketing/templates/generate', body, scope, { slow: true })));
    if (out) onMade(out);
  };
  if (asking) return asking;
  return (
    <Modal
      title="Write one for me"
      onClose={onClose}
      onSubmit={write}
      yes={busy ? 'Writing' : 'Go on'}
      busy={busy}
      disabled={!brief.trim() && !category}
    >
      <div className="ok-form">
        <Text
          label="What is it about?"
          rows={4}
          value={brief}
          onChange={setBrief}
          placeholder="Tell regulars about the new winter menu and invite them for a coffee"
          autoFocus
        />
        <Pick label="Kind" value={category} onChange={setCategory} options={[['', 'Any'], ...categories.map((c) => [c.id, c.label])]} />
        {credits ? <p className="muted">About {count(credits, 'credit', 'credits')}.</p> : null}
      </div>
    </Modal>
  );
}

export function FromPicture({ scope, onClose, onMade }) {
  const { run, busy } = useAct();
  const [picture, setPicture] = useState(null);
  const [form, setForm] = useState({ headline: '', text: '', cta_label: '', cta_url: '' });
  const set = (key) => (value) => setForm((was) => ({ ...was, [key]: value }));
  const make = async () => {
    const out = itemOf(
      await run(async () => {
        const stored = itemOf(await api.upload('/email-marketing/images', [{ field: 'file', file: picture }]));
        const words = Object.fromEntries(Object.entries(form).filter(([, value]) => value.trim()));
        return api.post('/email-marketing/templates/from-picture', { image_url: stored.url, ...words }, scope, { slow: true });
      }, 'The template is made.'),
    );
    if (out?.id) onMade(out.id);
  };
  return (
    <Modal
      title="Make one from a picture"
      hint="Your picture, with the words you put around it. A JPEG, PNG, GIF or WebP of at most 10 MB."
      onClose={onClose}
      onSubmit={make}
      yes="Make it"
      busy={busy}
      disabled={!picture}
    >
      <div className="ok-form">
        <div className="em-bar">
          <FileButton accept="image/jpeg,image/png,image/gif,image/webp" onFile={setPicture}>
            Choose a picture
          </FileButton>
          <span className="muted">{picture?.name}</span>
        </div>
        <Text label="Title" value={form.headline} onChange={set('headline')} maxLength={200} />
        <Text label="Words" rows={3} value={form.text} onChange={set('text')} />
        <div className="ok-form-row">
          <Text label="Button" placeholder="Book a table" value={form.cta_label} onChange={set('cta_label')} maxLength={80} />
          <Text label="Where the button goes" placeholder="https://" value={form.cta_url} onChange={set('cta_url')} />
        </div>
      </div>
    </Modal>
  );
}
