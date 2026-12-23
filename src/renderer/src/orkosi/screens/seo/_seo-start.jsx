/**
 * _seo-start.jsx — the start of SEO and its first run. Until the website was analysed, one priced button starts the
 * first analysis (the website, its options and what happens, numbered). While the analysis runs, one panel names
 * the website being read, shows its four steps with their marks and how far it is, and reads the website every 3 s
 * until it is done; a run that failed is the same panel stopped, with why (a bot wall: how to let the crawler
 * through) and a priced "Try again". Nothing is spent until a button that states its price is pressed.
 *
 *   POST /api/marketing/seo/onboard           { url, product_slug, track_keywords, country? } → 201 { site, audit, onboarding }
 *   GET  /api/marketing/seo/sites/:id         { site, onboarding, … } polled while the first run is going
 *   POST /api/marketing/seo/sites/:id/audit   "Try again" after a failed first run
 */
import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Field, Icon, Meter, Out, Toggle } from '../../kit.jsx';
import { hostOf, useSeoPrices } from './_parts.jsx';
import { PriceNote, PricedButton, usePaidAsk, usePricedPress } from './_price.jsx';
import { SETUP_STEPS, STEP_WORDS, runningNote, seoFirstRunGoing, setupPercent, startRefusal, wallWords } from './_seo-model.js';

const COUNTRIES = [
  ['', 'Detect from the website'],
  ['us', 'United States'],
  ['gb', 'United Kingdom'],
  ['pt', 'Portugal'],
  ['br', 'Brazil'],
  ['es', 'Spain'],
  ['fr', 'France'],
  ['de', 'Germany'],
];

const WHAT_HAPPENS = [
  ['globe', 'Read every page', 'The links of the website are followed, up to the pages your plan reads.'],
  ['list-checks', 'Check about 40 things', 'Titles, descriptions, headings, speed, pictures, links and more.'],
  ['key', 'Find the keywords to follow', 'Suggested from what the pages already say. Their positions are checked when you ask.'],
  ['clipboard-check', 'Write the action plan', 'Quick wins first, then the bigger fixes, in plain words.'],
];

/** A refused start, in its own words and with its next step. */
function Refusal({ error }) {
  const { go } = useOrkosi();
  const words = startRefusal(error);
  if (!words) return null;
  return (
    <div className="se-banner is-bad" role="alert">
      <Icon name="circle-alert" />
      <span>
        <strong>{words.title}.</strong> {words.words}
      </span>
      {words.go && (
        <button type="button" className="btn btn-sm" onClick={() => go(words.go)}>
          {words.go === 'hosting-domains' ? 'Connect a domain' : words.go === 'plan' ? 'See the plans' : 'Buy credits'}
        </button>
      )}
    </div>
  );
}

/** The website is known but not analysed yet: the one start, with its price and its options. */
export function FirstAnalysis({ url, onStarted }) {
  const { product } = useOrkosi();
  const prices = useSeoPrices();
  const paid = usePaidAsk(prices);
  const [track, setTrack] = useState(true);
  const [country, setCountry] = useState('');
  const [options, setOptions] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  // without keyword tracking the first analysis is the audit alone
  const key = track ? 'first_analysis' : 'audit';
  const price = prices.action(key);
  const press = usePricedPress(prices, price);
  const host = hostOf(url);
  const start = async () => {
    const yes = await paid.askAtPress({
      pick: (p) => p.actions?.[key],
      title: `Analyse ${host}?`,
      yes: 'Start the analysis',
      effects: [
        'The pages of the website are read and checked, and the website is scored',
        track ? 'The keywords it should be found for are picked and followed' : 'No keywords are picked: that can be done later',
        'The action plan is written from what is found',
        'It runs in the background and takes a few minutes',
      ],
    });
    if (!yes) return;
    setBusy(true);
    setError(null);
    try {
      const body = { url, product_slug: product.slug, track_keywords: track };
      if (country) body.country = country;
      await api.post('/marketing/seo/onboard', body);
      onStarted();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="se-start" aria-label="Start SEO">
      {paid.asking}
      <div>
        <h2>See how {host} is found</h2>
        <p className="muted">
          A first analysis reads the pages, scores the website on what search engines look at, and picks the keywords to follow. Nothing is
          spent until you press the button.
        </p>
        <div className="se-start-site">
          <Icon name="globe" size={14} />
          <strong>{host}</strong>
          <span className="muted">is the website Orkosi reads: the product&apos;s own address.</span>
        </div>
        <div className="row">
          <PricedButton
            prices={prices}
            price={price}
            press={press}
            label="Analyse the website"
            icon="search-check"
            primary
            small={false}
            disabled={busy}
            onPress={start}
          />
          <button type="button" className="btn btn-sm btn-ghost" aria-expanded={options} onClick={() => setOptions((v) => !v)}>
            <Icon name={options ? 'chevron-down' : 'chevron-right'} /> Options
          </button>
        </div>
        <PriceNote press={press} />
        <Refusal error={error} />
        {options && (
          <div className="se-start-options ok-form">
            <Field label="Country" hint="Where its customers search. Google is asked as if from there.">
              <select className="input select" value={country} onChange={(e) => setCountry(e.target.value)}>
                {COUNTRIES.map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            <Toggle
              checked={track}
              onChange={setTrack}
              label="Find and follow keywords"
              hint="Part of the price. Without it the first analysis is the audit alone."
            />
          </div>
        )}
      </div>
      <div>
        <h3 className="se-note">What happens</h3>
        <ol className="se-steps-list">
          {WHAT_HAPPENS.map(([icon, title, hint], i) => (
            <li key={title} className="se-step">
              <span className="se-n">{i + 1}</span>
              <span>
                <strong>
                  <Icon name={icon} size={13} /> {title}
                </strong>
                <span className="muted">{hint}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/** A wall the website's bot protection put up: what happened and how to let the crawler through. */
export function WallNote({ blocked }) {
  const words = wallWords(blocked);
  if (!words) return null;
  return (
    <div className="se-wall" role="alert" data-wall-kind={blocked.kind}>
      <h4>
        <Icon name="shield-alert" /> {words.title}
      </h4>
      <p>{words.words}</p>
      <p>
        <strong>To let the crawler through:</strong>
      </p>
      <ol>
        {words.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      {words.guide && <Out href={words.guide}>Cloudflare&apos;s guide to Bot Fight Mode</Out>}
    </div>
  );
}

const STEP_ICON = { pending: 'circle', running: 'loader-circle', done: 'circle-check', failed: 'circle-x', skipped: 'circle' };

/**
 * The first analysis while it runs, or what stopped it. Polls the website every 3 s only while a step is going and
 * tells `onChanged` once it is done or failed. Draws nothing when there is no first run or it finished.
 */
export function GettingData({ site, onChanged }) {
  const [live, setLive] = useState(site.onboarding || null);
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => setLive(site.onboarding || null), [site.onboarding]);
  useEffect(() => setDismissed(false), [site.id]);
  const status = live?.status || null;
  const active = seoFirstRunGoing(status);
  useEffect(() => {
    if (!active) return undefined;
    let over = false;
    const timer = setInterval(async () => {
      try {
        const r = await api.get(`/marketing/seo/sites/${site.id}`);
        const next = r?.onboarding || r?.site?.onboarding || null;
        if (over) return;
        if (next) setLive(next);
        if (!next || !seoFirstRunGoing(next.status)) onChanged?.();
      } catch {
        /* the next read may answer */
      }
    }, 3000);
    return () => {
      over = true;
      clearInterval(timer);
    };
  }, [active, site.id, onChanged]);

  const prices = useSeoPrices(site.id);
  const paid = usePaidAsk(prices);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const retry = async () => {
    const yes = await paid.askAtPress({
      pick: (p) => p.actions?.audit,
      title: 'Try the analysis again?',
      yes: 'Run the audit',
      effects: [
        'The website is read again, page by page, and scored',
        'The action plan is written from what is found',
        'It runs in the background and takes a few minutes',
      ],
    });
    if (!yes) return;
    setBusy(true);
    try {
      await api.post(`/marketing/seo/sites/${site.id}/audit`, {});
      setDismissed(true);
      onChanged?.();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  if (!status || dismissed || (status !== 'failed' && !active)) return null;
  const steps = live?.steps || {};
  const host = hostOf(site.url);
  const failed = status === 'failed';
  const percent = setupPercent(steps);
  return (
    <section
      className={`se-getting ${failed ? 'is-bad' : ''}`}
      aria-busy={failed ? undefined : 'true'}
      data-state={failed ? 'error' : 'running'}
      data-status={status}
    >
      {paid.asking}
      <div className="se-getting-head">
        <span className="se-mark-box" aria-hidden="true">
          <Icon name={failed ? 'circle-x' : 'loader-circle'} className={failed ? '' : 'spin'} size={20} />
        </span>
        <div>
          <h3>{failed ? 'The set-up did not finish' : `Getting your data from ${host}`}</h3>
          <p className="muted se-note">
            {failed
              ? live?.error || live?.blocked
                ? 'The first analysis stopped. Try again runs a fresh audit.'
                : 'Something went wrong while analysing the website. Try again runs a fresh audit.'
              : runningNote(status, live?.attempt)}
          </p>
        </div>
      </div>
      {!failed && <Meter value={Math.max(4, percent)} of={100} tone="info" />}
      <ol className="se-getting-steps">
        {SETUP_STEPS.map((step) => {
          const state = steps[step.key] || 'pending';
          return (
            <li key={step.key} data-step-state={state}>
              <Icon name={STEP_ICON[state] || 'circle'} className={state === 'running' ? 'spin' : ''} size={14} />
              <span>
                <strong>{step.label}</strong>
                <span className="muted">{STEP_WORDS[state] === null ? step.hint : STEP_WORDS[state] || step.hint}</span>
              </span>
            </li>
          );
        })}
      </ol>
      {failed && (
        <>
          <WallNote blocked={live?.blocked} />
          {live?.error && !live?.blocked && <p className="se-bad">{live.error}</p>}
          {error && <p className="se-bad">{error.message || 'The audit could not be started.'}</p>}
          <div className="row">
            <PricedButton
              prices={prices}
              price={prices.action('audit')}
              label="Try again"
              icon="rotate-cw"
              disabled={busy}
              onPress={retry}
            />
          </div>
        </>
      )}
    </section>
  );
}
