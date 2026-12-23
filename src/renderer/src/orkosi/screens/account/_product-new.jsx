/**
 * _product-new.jsx — a new product: from one sentence, or from a website that already exists. Both end on the same
 * review (_product-review.jsx), where it is started.
 *
 *   POST /api/onboarding/wizard/from-description    { description } → { data: { tags, idea: { title, summary } } }
 *   POST /api/onboarding/wizard/identity            { idea, tags, field: 'all' } → { data: { identity: { names, tagline, category, target_audience } } }
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Field, Icon, Page, Panel, useAct } from '../../kit.jsx';
import { FromSite } from './_product-site.jsx';
import { Review } from './_product-review.jsx';
import { DESCRIPTION, answersOf, clip } from './_products.js';

export function NewProduct({ start, kinds, brands, onBack }) {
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
            <span className="muted">Orkosi proposes a name and a look, then builds it.</span>
          </button>
          <button type="button" className="ac-door" onClick={() => setWay('site')}>
            <Icon name="globe" size={20} />
            <strong>I have a website</strong>
            <span className="muted">Give its address. Its pages, pictures and brand come over.</span>
          </button>
        </div>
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
  const go = async () => {
    const read = itemOf(await run(() => api.post('/onboarding/wizard/from-description', { description: words })));
    if (!read) return;
    const idea = clip(read.idea?.summary || read.idea?.title || words, 600);
    // (a name that cannot be proposed does not stop the start: the review asks for one)
    const found = await api
      .post('/onboarding/wizard/identity', { idea: idea.length < 10 ? words : idea, tags: read.tags || [], field: 'all' })
      .then(
        (b) => itemOf(b)?.identity || {},
        (err) => (toast(err.message), {}),
      );
    onReady({
      ...answersOf({
        name: found.names?.[0] || '',
        tagline: found.tagline || '',
        category: found.category || '',
        audience: found.target_audience || '',
        description: words,
        type: 'saas',
      }),
      names: found.names || [],
    });
  };
  return (
    <Panel title="What do you want to build?">
      <form
        className="ac-stack"
        onSubmit={(e) => {
          e.preventDefault();
          go();
        }}
      >
        <Field label="In your own words" hint="What it is and who it is for. One sentence is enough.">
          <textarea
            className="input"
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
            {busy && <Icon name="loader-circle" className="spin" />} {busy ? 'Thinking of a name' : 'Continue'}
          </button>
        </div>
      </form>
    </Panel>
  );
}
