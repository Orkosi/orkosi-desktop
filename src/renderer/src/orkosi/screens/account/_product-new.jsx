/**
 * _product-new.jsx — a new product: from one sentence, or from a website that already exists. Hosted products end at the
 * review. A local idea stays in the renderer and starts as an unsent message in an unassigned folder.
 *
 *   POST /api/onboarding/wizard/from-description    { description } → { data: { tags, idea: { title, summary } } }
 *   POST /api/onboarding/wizard/identity            { idea, tags, field: 'all' } → { data: { identity: { names, tagline, category, target_audience } } }
 */
import { useRef, useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Field, Icon, Page, Panel, useAct, useLoad } from '../../kit.jsx';
import { call } from '../../../desktop.js';
import { openLocalIdea } from '../../../bus.js';
import { FromSite } from './_product-site.jsx';
import { Review } from './_product-review.jsx';
import { DESCRIPTION, answersOf, clip } from './_products.js';

export function NewProduct({ start, kinds, brands, onBack }) {
  const { origin, products } = useOrkosi();
  const { run, busy } = useAct();
  const saved = useLoad(async () => itemOf(await api.get('/onboarding/brand/state')), [start]);
  const draft = saved.data;
  const [outside, setOutside] = useState(false);
  const resume = draft?.open_draft_id && !draft.completed;
  const path = resume ? '/' + encodeURIComponent(draft.open_draft_id) : products.length ? '?intent=add-product' : '';
  const browser = async () => {
    if (await run(() => call('open:external', `${origin}/onboarding/wizard${path}`).then(() => true))) setOutside(true);
  };
  const [way, setWay] = useState(start);
  const [answers, setAnswers] = useState(null);
  const back =
    way === 'choose'
      ? { label: 'Products & brands', onClick: onBack }
      : {
          label: 'Start another way',
          onClick: () => {
            setAnswers(null);
            setWay('choose');
          },
        };
  const hint = answers
    ? 'Look it over, change what you like, then start it.'
    : way === 'site'
      ? 'Orkosi reads your website and builds your product from it. Reading it is free.'
      : 'Nothing is started or charged before you say so on the last screen.';
  return (
    <Page title="New product" hint={hint} back={back} narrow>
      {way === 'choose' && (
        <div className="ac-doors">
          <button type="button" className="ac-door" onClick={() => setWay('idea')}>
            <Icon name="sparkles" size={20} />
            <strong>Describe it in one sentence</strong>
            <span className="muted">Start with Orkosi or work in a folder on this computer.</span>
          </button>
          <button type="button" className="ac-door" onClick={() => setWay('site')}>
            <Icon name="globe" size={20} />
            <strong>I have a website</strong>
            <span className="muted">Give its address. Its pages, pictures and brand come over.</span>
          </button>
        </div>
      )}
      {way === 'choose' && (
        <Panel
          title={resume ? draft.brand_name || 'Unfinished product' : 'More setup options'}
          hint={
            outside
              ? 'When you finish in the browser, refresh your products here.'
              : 'Use the full wizard for existing code, layouts, logos and other options.'
          }
        >
          <div className="row">
            <button type="button" className="btn" disabled={busy || saved.loading} onClick={browser}>
              {resume ? 'Resume in the browser' : 'Open the full wizard in the browser'} <Icon name="external-link" />
            </button>
            {outside && (
              <button type="button" className="btn btn-primary" onClick={onBack}>
                Refresh products
              </button>
            )}
          </div>
        </Panel>
      )}
      {way === 'idea' && !answers && <Sentence onReady={setAnswers} />}
      {way === 'site' && !answers && <FromSite onReady={setAnswers} />}
      {answers && <Review from={answers} kinds={kinds} brands={brands} onDone={onBack} />}
    </Page>
  );
}

function Sentence({ onReady }) {
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const [text, setText] = useState('');
  const words = text.trim();
  const [local, setLocal] = useState(false);
  const submitting = useRef(false);
  const go = () =>
    run(async () => {
      // Never create a hosted product and then try to take its already queued tasks.
      if (local) {
        const tools = await call('tools:detect');
        if (!tools.agents.some((tool) => tool.installed))
          throw new Error('No coding tool was found. Check your tools in Settings before choosing a folder.');
        const folder = await call('ws:add-folder', '', { newIdea: true });
        if (folder) openLocalIdea(folder, words);
        return;
      }
      const read = itemOf(await api.post('/onboarding/wizard/from-description', { description: words }, undefined, { slow: true }));
      if (!read) return;
      const idea = clip(read.idea?.summary || read.idea?.title || words, 600);
      // (a name that cannot be proposed does not stop the start: the review asks for one)
      const found = await api
        .post('/onboarding/wizard/identity', { idea: idea.length < 10 ? words : idea, tags: read.tags || [], field: 'all' }, undefined, {
          slow: true,
        })
        .then(
          (b) => itemOf(b)?.identity || {},
          (err) => (toast(err.message), {}),
        );
      onReady({
        ...answersOf({
          name: clip(found.names?.[0], 60),
          tagline: clip(found.tagline, 120),
          category: found.category || '',
          audience: clip(found.target_audience, 500),
          description: words,
          type: 'saas',
        }),
        names: [...new Set((found.names || []).map((name) => clip(name, 60)).filter(Boolean))],
      });
    });
  return (
    <Panel title="What do you want to build?">
      <form
        className="ac-stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (submitting.current || words.length < DESCRIPTION.min) return;
          submitting.current = true;
          go().finally(() => {
            submitting.current = false;
          });
        }}
      >
        <div className="ac-bar" role="group" aria-label="Where to build">
          <button type="button" className="btn" aria-pressed={!local} disabled={busy} onClick={() => setLocal(false)}>
            <Icon name="cloud" /> Orkosi cloud
          </button>
          <button type="button" className="btn" aria-pressed={local} disabled={busy} onClick={() => setLocal(true)}>
            <Icon name="folder" /> This computer
          </button>
        </div>
        <p className="muted">
          {local
            ? 'Choose a new empty folder. Review your idea before sending it to your own coding tool. No hosted product or Orkosi task is created.'
            : 'Orkosi suggests a name and design. You review the cost before starting a hosted build.'}
        </p>
        <Field label="In your own words" hint="What it is and who it is for. One sentence is enough.">
          <textarea
            className="input"
            disabled={busy}
            rows={4}
            autoFocus
            maxLength={DESCRIPTION.max}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="A booking page for a small cafe, where guests reserve a table"
          />
        </Field>
        <div className="row end">
          <button type="submit" className="btn btn-primary" disabled={busy || words.length < DESCRIPTION.min}>
            {busy && <Icon name="loader-circle" className="spin" />}{' '}
            {local ? 'Choose an empty folder' : busy ? 'Thinking of a name' : 'Continue'}
          </button>
        </div>
      </form>
    </Panel>
  );
}
