/**
 * _product-site.jsx — a product from a website that already exists: its address, which pages come first, the reading
 * followed until the first pages are in.
 *
 *   POST /api/website-import/discover      { url } → { data: { url, pagesFound, ranked: [{ route, title, credits }], setup, not_offered, content } }
 *   POST /api/website-import               { url, attestation, pages_found, setup_routes, planned_routes, queue_rest, … } → 202 { data: import }
 *   GET  /api/website-import/:id           { data: { status, brand, detected_type, signals, stats, error } }
 *   POST /api/website-import/:id/cancel, POST /api/website-import/:id/retry
 */
import { useEffect, useRef, useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Field, Icon, Panel, Toggle, useAct } from '../../kit.jsx';
import { Note, countOf, creditWords, hostOf } from './_parts.jsx';
import { importState } from './_copied.js';
import { OWN_SITE, answersOfImport, importReady } from './_products.js';

export function FromSite({ onReady }) {
  const [found, setFound] = useState(null);
  const [job, setJob] = useState(null);
  const [mode, setMode] = useState('faithful');
  if (job)
    return (
      <Reading
        first={job}
        onReady={(read) => onReady(answersOfImport(read, mode))}
        onStop={() => {
          setJob(null);
          setFound(null);
        }}
      />
    );
  if (found) return <Pages found={found} mode={mode} setMode={setMode} onStarted={setJob} />;
  return <Address onFound={setFound} />;
}

function Address({ onFound }) {
  const { run, busy } = useAct();
  const [url, setUrl] = useState('');
  const [mine, setMine] = useState(false);
  const look = async () => {
    const address = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
    const read = itemOf(await run(() => api.post('/website-import/discover', { url: address })));
    if (read) onFound({ ...read, url: read.url || address });
  };
  return (
    <Panel title="Your website">
      <form
        className="ac-stack"
        onSubmit={(e) => {
          e.preventDefault();
          look();
        }}
      >
        <Field label="Its address">
          <input className="input" autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="www.example.com" />
        </Field>
        <label className="ac-check">
          <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />
          <span>{OWN_SITE}</span>
        </label>
        <div className="row end">
          <button type="submit" className="btn btn-primary" disabled={busy || !mine || !url.trim().includes('.')}>
            {busy && <Icon name="loader-circle" className="spin" />} {busy ? 'Looking at your website' : 'Look at my website'}
          </button>
        </div>
      </form>
    </Panel>
  );
}

const isHome = (route) => route === '/' || route === '';

function Pages({ found, mode, setMode, onStarted }) {
  const { toast } = useOrkosi();
  const setup = found.setup || {};
  const ranked = found.ranked || [];
  const most = Number(setup.setup_pages) || 1;
  const [on, setOn] = useState((setup.covered || []).map((p) => p.route));
  const [rest, setRest] = useState(true);
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState(null); // files the site no longer serves: the server's words
  const picked = ranked.map((p) => p.route).filter((r) => isHome(r) || on.includes(r));
  const start = async (acceptMissing) => {
    setBusy(true);
    try {
      const job = itemOf(
        await api.post('/website-import', {
          url: found.url,
          attestation: true,
          pages_found: found.pagesFound,
          pages_capped: found.capped || undefined,
          setup_routes: picked,
          planned_routes: rest ? [...new Set([...picked, ...(setup.planned_routes || [])])] : picked,
          queue_rest: rest ? undefined : false,
          not_offered: found.not_offered || undefined,
          content: found.content ?? undefined,
          accept_missing: acceptMissing || undefined,
        }),
      );
      onStarted(job);
    } catch (err) {
      if (err.code === 'SOURCE_ASSETS_MISSING') setGone(err.message);
      else toast(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Panel title={hostOf(found.url)} hint={found.message || `Found ${countOf(found.pagesFound, 'page')}`}>
        <div className="ac-stack">
          <p>
            Pick up to {countOf(most, 'page')} to have from the start. {setup.line}
          </p>
          <div className="ac-pages" role="group" aria-label="Pages of your website">
            {ranked.map((p) => {
              const checked = picked.includes(p.route);
              return (
                <label key={p.route} className="ac-check">
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={isHome(p.route) || (!checked && picked.length >= most)}
                    onChange={(e) => setOn(e.target.checked ? [...on, p.route] : on.filter((r) => r !== p.route))}
                  />
                  <span>
                    {p.title || p.label || p.route}
                    <span className="muted">
                      {p.route}
                      {p.credits > 0 ? ` · ${creditWords(p.credits)}` : ''}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
          <Toggle
            checked={rest}
            onChange={setRest}
            label="Build the other pages afterwards"
            hint={`One at a time while your credits last, at ${creditWords(setup.credits_per_page)} a page at most. Off: they stay as a list.`}
          />
          <Field label="How it should look">
            <select className="input select" value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="faithful">Like my website is now</option>
              <option value="rebrand">My pages with a new look</option>
            </select>
          </Field>
          <div className="row end">
            <button type="button" className="btn btn-primary" onClick={() => start(false)} disabled={busy || !picked.length}>
              {busy && <Icon name="loader-circle" className="spin" />} Read these pages
            </button>
          </div>
        </div>
      </Panel>
      {gone && (
        <Note
          tone="warn"
          title="Some files of your website are gone"
          action={
            <button type="button" className="btn btn-sm" onClick={() => start(true)} disabled={busy}>
              Bring what still loads
            </button>
          }
        >
          {gone}
        </Note>
      )}
    </>
  );
}

const LOOK_EVERY = 2000;

function Reading({ first, onReady, onStop }) {
  const { run, busy } = useAct();
  const [job, setJob] = useState(first);
  const ready = useRef(onReady);
  ready.current = onReady;
  const failed = job.status === 'failed';
  const over = failed || job.status === 'cancelled';
  useEffect(() => {
    if (importReady(job)) return void ready.current(job);
    if (over) return undefined;
    // (one look after the other: the next is asked only once this one is answered; a look that fails is tried again)
    const timer = setTimeout(
      () =>
        api.get(`/website-import/${job.id}`).then(
          (b) => setJob(itemOf(b)),
          () => setJob((j) => ({ ...j })),
        ),
      LOOK_EVERY,
    );
    return () => clearTimeout(timer);
  }, [job, over]);
  const [word] = importState(job.status);
  const again = async () => {
    const next = itemOf(await run(() => api.post(`/website-import/${job.id}/retry`, {})));
    if (next) setJob(next);
  };
  const stop = async () => {
    if (over || (await run(() => api.post(`/website-import/${job.id}/cancel`), 'The reading is stopped.'))) onStop();
  };
  const seen = Number(job.stats?.pagesCrawled ?? job.stats?.pagesCloned) || 0;
  return (
    <Panel title={hostOf(job.source_url)}>
      {over ? (
        <Note
          tone="bad"
          title="Your website could not be read"
          action={
            <span className="ac-line-actions">
              <button type="button" className="btn btn-sm btn-primary" onClick={again} disabled={busy}>
                Try again
              </button>
              <button type="button" className="btn btn-sm" onClick={stop} disabled={busy}>
                Another address
              </button>
            </span>
          }
        >
          {job.error || 'Nothing was charged.'}
        </Note>
      ) : (
        <div className="ac-stack" role="status">
          <p>
            <Icon name="loader-circle" className="spin" /> {word}
            {seen > 0 ? `, ${countOf(seen, 'page')} so far` : ''}. This takes a minute or two.
          </p>
          <div className="row end">
            <button type="button" className="btn btn-sm" onClick={stop} disabled={busy}>
              Stop
            </button>
          </div>
        </div>
      )}
    </Panel>
  );
}
