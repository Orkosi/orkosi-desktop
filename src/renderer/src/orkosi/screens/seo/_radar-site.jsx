/**
 * _radar-site.jsx — what is known about one website from public records only: the risk, the reasons for it one per
 * line, then the facts (how old the name is, who registered it, where it is hosted, its certificate, what it is
 * built with). The mention window shows it for the website a mention is on; the radar's own card for the customer's.
 *
 * The server answers a website it is still reading at once, with `pending: true` (and what it held before, when it
 * has it), and reads on: `useAskAgain` asks again every few seconds, about a minute at most.
 */
import { useEffect, useState } from 'react';
import { Badge, Facts, Icon, Skeleton, fmt } from '../../kit.jsx';
import { SITE_ASK_AGAIN_MS, SITE_ASK_AGAIN_TRIES, siteBeingRead, siteFacts } from './_radar-model.js';
import { riskOf } from './_radar-words.js';

const LEVEL = { ok: 'ok', good: 'ok', info: 'muted', note: 'muted', warn: 'warn', warning: 'warn', bad: 'bad', danger: 'bad' };
/** What a screen reader hears before each line: the level is otherwise only the icon and its colour. */
const LEVEL_WORD = { ok: 'Good', muted: 'Note', warn: 'Warning', bad: 'Danger' };

/**
 * Asks again while `active`, every few seconds and a bounded number of times (`ask` is a stable function).
 * Answers true once it gave up: the caller then shows what it holds, or that the records could not be read now.
 */
export function useAskAgain(active, ask, { everyMs = SITE_ASK_AGAIN_MS, tries = SITE_ASK_AGAIN_TRIES } = {}) {
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    if (!active) return undefined;
    setGaveUp(false);
    let n = 0;
    const timer = setInterval(async () => {
      n += 1;
      if (n > tries) {
        clearInterval(timer);
        setGaveUp(true);
        return;
      }
      await ask();
    }, everyMs);
    return () => clearInterval(timer);
  }, [active, ask, everyMs, tries]);
  return gaveUp;
}

/**
 * A website's reading in its four states: being read (`pending` with nothing held), not read (null), the reading.
 * `gaveUp`: nobody waits any more, so a reading still pending is shown as what it holds, or as not read.
 */
export function SiteReading({ site, gaveUp = false }) {
  if (siteBeingRead(site) && !gaveUp) {
    return (
      <div className="ok-stack" role="status" aria-label="Reading the public records of this website">
        <Skeleton lines={3} />
        <p className="se-note">Reading the public records of this website. This can take a minute.</p>
      </div>
    );
  }
  if (!site || siteBeingRead(site)) return <p className="muted">The public records of this website could not be read right now.</p>;
  const [tone, words, about] = riskOf(site.risk);
  const signals = Array.isArray(site.signals) ? site.signals : [];
  const facts = siteFacts(site);
  return (
    <div className="ok-stack">
      <div className="se-inline">
        <Badge tone={tone} status={site.risk || 'unknown'}>
          {words}
        </Badge>
        <span className="muted">{about}</span>
      </div>
      {signals.length > 0 && (
        <ul className="se-signals" aria-label="What its public records say">
          {signals.map((s) => {
            const level = LEVEL[s.level] || 'muted';
            return (
              <li key={s.text} className={`is-${level}`}>
                <Icon name={level === 'ok' ? 'check' : level === 'muted' ? 'info' : 'circle-alert'} size={14} label={LEVEL_WORD[level]} />
                {s.text}
              </li>
            );
          })}
        </ul>
      )}
      {facts.length > 0 && <Facts items={facts} />}
      {site.checked_at && <p className="se-note">Read {fmt.ago(site.checked_at)}.</p>}
    </div>
  );
}
