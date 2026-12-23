/**
 * _blog-generate.jsx — "Draft it for me": an article written in the background from a followed keyword, an AI
 * question, a saved competitor, or the owner's own words. Two views in one window:
 *
 *   the form   what it is written from, the kind of article and the tone (all the choices and the prices come from
 *              GET /api/marketing/blog/generate/options); the price is on the button, and the press asks first
 *              (the one price gate of the SEO screens, ./_price.jsx)
 *   the run    POST /api/marketing/blog/generate answers at once with a run (202); the window then shows its phase,
 *              what it is doing and how far it is (GET /api/marketing/blog/jobs/:id, every 2 s while it goes)
 *              until the article is there. "Run in the background" leaves it going: the list shows it and the draft
 *              appears there when it is done.
 *
 * The article is stored as a draft: nothing is published. The retry key is tied to what was asked: sending the same
 * ask again (a lost answer, a second press) hands back the run already queued instead of charging for a second one.
 * A run that failed gave everything back, so trying again is a new ask with a new key.
 */
import { useEffect, useRef, useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Failed, Icon, Modal, Skeleton, Tabs, useLoad } from '../../kit.jsx';
import { useBlogPrices } from './_blog-credits.js';
import SourceFields from './_blog-generate-fields.jsx';
import {
  SOURCES,
  SOURCE_WORDS,
  articleShape,
  askOf,
  isActive,
  payloadOf,
  pictureNotice,
  priceSentence,
  problemOf,
  retryKey,
  runView,
  startForm,
  startRun,
} from './_blog-model.js';
import { PricedButton, usePaidAsk } from './_price.jsx';
import { RunBar } from './_blog-runs.jsx';

/** When the settings carry no list of tones: the blog's own voice only. */
const BRAND_TONE = [{ id: 'brand', label: 'Your brand voice' }];
/** How often one run is asked for (the window shows each step as it is taken). */
const RUN_POLL_MS = 2000;
/** How long the finished run stays on screen before its article opens. */
const OPEN_AFTER_MS = 3000;
const HEADLINE = {
  waiting: 'Writing your article',
  running: 'Writing your article',
  done: 'The article is written',
  failed: 'The article was not written',
};
const STAGE_ICON = { waiting: 'newspaper', running: 'newspaper', done: 'circle-check', failed: 'triangle-alert' };

/** One run, asked for until it ends. @returns {object|null} the run as last read */
function useBlogRun(started) {
  const id = started?.id ?? null;
  const [active, setActive] = useState(false);
  const read = useLoad(() => api.get(`/marketing/blog/jobs/${id}`), [id], { skip: !id, every: active ? RUN_POLL_MS : 0 });
  const job = (read.data !== undefined && itemOf(read.data)) || started;
  const going = isActive(job);
  useEffect(() => setActive(going), [going]);
  return job;
}

/** The run as it is: the icon, the headline, the words, the phase and the bar. */
export function RunStage({ job }) {
  const view = runView(job);
  const notice = pictureNotice(job);
  return (
    <div className={`bl-stage is-${view.state}`} data-run={view.state}>
      <Icon name={STAGE_ICON[view.state]} size={28} />
      <div role="status">
        <h3>{HEADLINE[view.state]}</h3>
        <p className="muted">{view.words}</p>
        {notice && <p className="muted">{notice}</p>}
      </div>
      {view.phase && view.state !== 'done' && <Badge tone="info">{view.phase}</Badge>}
      {view.state !== 'failed' && <RunBar job={job} />}
    </div>
  );
}

/**
 * @param {object} props
 * @param {object|null} props.settings the blog's settings (its tone, the tones and lengths to choose from, the limits)
 * @param {{ source?: string, id?: string|number }|null} [props.preset] what a "Write an article" link asked for
 * @param {() => void} props.onClose closed with nothing running, or while the run goes on in the background
 * @param {(job: object) => void} [props.onQueued] a run was queued (the list behind starts showing it)
 * @param {(job: object) => void} props.onWritten the article is there and is to be opened
 */
export default function GenerateDialog({ settings, preset = null, onClose, onQueued, onWritten }) {
  const { product, toast } = useOrkosi();
  const prices = useBlogPrices(product.slug);
  const paid = usePaidAsk(prices);
  const options = prices.options;
  const tones = settings?.options?.tones?.length ? settings.options.tones : BRAND_TONE;
  const blogTone = tones.some((t) => t.id === settings?.tone) ? settings.tone : tones[0].id;
  const length = (settings?.options?.article_lengths || []).find((l) => l.id === settings?.article_length);

  const [form, setForm] = useState(null);
  useEffect(() => {
    if (options && !form) setForm(startForm(options, { tone: blogTone, preset: preset?.source ? preset : null }));
  }, [options, form, blogTone, preset]);
  const set = (patch) => setForm((prev) => ({ ...prev, ...patch }));

  // a new key whenever the ask changes; the same key while it stays the same
  const lastKey = useRef({ ask: '', key: '' });
  const keyFor = (ask) => {
    if (lastKey.current.ask !== ask) lastKey.current = { ask, key: retryKey() };
    return lastKey.current.key;
  };

  const [started, setStarted] = useState(null);
  const [busy, setBusy] = useState(false);
  const job = useBlogRun(started);

  const start = async () => {
    const shape = articleShape(options?.article);
    const yes = await paid.askAtPress({
      pick: (fresh) => fresh.article,
      title: 'Write this article?',
      yes: 'Write it',
      effects: [
        `Written ${SOURCE_WORDS[form.source].toLowerCase()}${shape ? `: ${shape}` : ''}`,
        'Stored as a draft: nothing is published',
        'Given back if no article comes out',
      ],
    });
    if (!yes) return;
    const key = keyFor(askOf(form, product.slug));
    setBusy(true);
    try {
      const run = await startRun({
        post: async () => itemOf(await api.post('/marketing/blog/generate', payloadOf(form, { productSlug: product.slug, blogTone, key }))),
        lookup: async () => itemOf(await api.get(`/marketing/blog/generate/${encodeURIComponent(key)}`)),
      });
      setStarted(run);
      onQueued?.(run);
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  };

  // the article is there: it opens by itself after the moment that says so, unless it was opened or closed first
  const written = useRef(onWritten);
  written.current = onWritten;
  const done = job?.status === 'done';
  useEffect(() => {
    if (!done) return undefined;
    const id = setTimeout(() => written.current(job), OPEN_AFTER_MS);
    return () => clearTimeout(id);
  }, [done, job]);

  const tryAgain = () => {
    lastKey.current = { ask: '', key: '' };
    setStarted(null);
  };

  const problem = form && options ? problemOf(form, options, settings?.limits) : 'Reading what you can write from.';
  const shape = articleShape(options?.article);
  const price = options ? priceSentence(options, prices.say) : null;

  if (job)
    return (
      <Modal title="Draft it for me" onClose={onClose} footer={null}>
        <RunStage job={job} />
        <div className="row end">
          {isActive(job) ? (
            <>
              <button type="button" className="btn" onClick={onClose}>
                Run in the background
              </button>
              <button type="button" className="btn btn-primary" disabled>
                <Icon name="loader-circle" className="spin" /> Writing
              </button>
            </>
          ) : job.status === 'done' ? (
            <>
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Close
              </button>
              <button type="button" className="btn btn-primary" onClick={() => onWritten(job)}>
                Read the article
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Close
              </button>
              <button type="button" className="btn btn-primary" onClick={tryAgain}>
                Try again
              </button>
            </>
          )}
        </div>
      </Modal>
    );

  return (
    <Modal
      title="Draft it for me"
      hint="Choose a keyword, an AI question or a competitor, or say it in your own words. The article is written in the background and stored as a draft: nothing is published."
      onClose={() => !busy && onClose()}
      wide
      footer={null}
    >
      {paid.asking}
      <div className="ok-stack">
        {prices.failed && !options && <Failed error={prices.error} onRetry={prices.reload} />}
        {!prices.failed && !form && <Skeleton lines={5} />}
        {form && options && (
          <>
            <Tabs items={SOURCES} value={form.source} onChange={(source) => set({ source })} label="Write it from" />
            <SourceFields
              form={form}
              set={set}
              options={options}
              tones={tones}
              limits={settings?.limits}
              disabled={busy}
              onLeave={onClose}
            />
            {(length || shape) && (
              <p className="muted bl-generate-note">
                Written as "How they are written" says
                {length ? `: ${length.label.toLowerCase()} length (${length.words})` : ''}
                {shape ? `, ${shape}` : ''}.
              </p>
            )}
            {price && <p className="muted bl-generate-note">{price}</p>}
          </>
        )}
      </div>
      <div className="row end">
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <PricedButton
          prices={prices}
          price={prices.price}
          label={busy ? 'Asking…' : 'Write the article'}
          icon="sparkles"
          primary
          small={false}
          bare={busy}
          disabled={busy || Boolean(problem)}
          title={typeof problem === 'string' ? problem : undefined}
          onPress={start}
        />
      </div>
    </Modal>
  );
}
