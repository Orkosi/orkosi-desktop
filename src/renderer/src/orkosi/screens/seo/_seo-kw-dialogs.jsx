/**
 * _seo-kw-dialogs.jsx — the three ways the Keywords tab finds new keywords, each a window that asks nothing and
 * spends nothing until the button that carries the price is pressed, then lets the person pick what to follow
 * (following what was picked is free):
 *
 *   Discover   POST /api/marketing/seo/sites/:id/keywords/discover  {}  → `{ items: [{ keyword, intent, difficulty,
 *              search_volume, recommended, is_tracking, reason }], tracked, cost_cents, waived }` (422 until an audit ran)
 *   Research   POST …/keywords/research  { seed, country?, limit }  → `{ items, country, language, cost_cents, waived }`
 *   Ideas      POST …/keywords/ideas  { seed | domain, limit }  → `{ data: { items: [{ keyword, search_volume,
 *              difficulty, cpc_cents, intent, tracked }], country, language } }`
 *   Follow     POST …/keywords  { keywords, source, country?, language? }  → 201
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { Badge, Empty, Field, Icon, Modal, Skeleton, Table, Tabs, fmt, useAct } from '../../kit.jsx';
import { creditWords, useSeoPrices } from './_parts.jsx';
import { PriceNote, PricedButton, usePricedPress } from './_price.jsx';
import { DifficultyCell, VolumeCell } from './_seo-kw-parts.jsx';

const plural = (n) => `${fmt.num(n)} keyword${n === 1 ? '' : 's'}`;
const costWords = (price) => (creditWords(price) ? `One run costs ${creditWords(price)}.` : 'A run uses credits.');

/** The market an answer was researched in: what is added is followed in that country and language. */
export function marketOf(answer) {
  if (!answer || typeof answer !== 'object') return {};
  const country = typeof answer.country === 'string' ? answer.country.trim().toLowerCase() : '';
  if (!/^[a-z]{2,5}$/.test(country)) return {};
  const language = typeof answer.language === 'string' ? answer.language.trim().toLowerCase() : '';
  return /^[a-z-]{2,5}$/.test(language) ? { country, language } : { country };
}

/** Rows to pick from: a box in front of each one that is not followed already, and "all" in the heading. */
function PickTable({ rows, picked, setPicked, isTaken, cols, label }) {
  const open = rows.filter((r) => !isTaken(r));
  const all = open.length > 0 && open.every((r) => picked.has(r.keyword));
  const toggle = (word) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(word)) next.delete(word);
      else next.add(word);
      return next;
    });
  return (
    <div className="se-scroll">
      <Table
        label={label}
        rows={rows}
        keyOf={(r) => r.keyword}
        cols={[
          {
            key: 'pick',
            label: (
              <input
                type="checkbox"
                aria-label="Pick all"
                checked={all}
                disabled={!open.length}
                onChange={() => setPicked(all ? new Set() : new Set(open.map((r) => r.keyword)))}
              />
            ),
            width: 36,
            render: (r) =>
              isTaken(r) ? null : (
                <input
                  type="checkbox"
                  aria-label={`Pick ${r.keyword}`}
                  checked={picked.has(r.keyword)}
                  onChange={() => toggle(r.keyword)}
                />
              ),
          },
          {
            key: 'keyword',
            label: 'Keyword',
            render: (r) => (
              <span className={`se-inline ${isTaken(r) ? 'se-dim' : ''}`}>
                {r.keyword}
                {isTaken(r) && <Badge>Followed already</Badge>}
                {!isTaken(r) && r.recommended && <Badge tone="info">Recommended</Badge>}
              </span>
            ),
          },
          ...cols,
        ]}
      />
    </div>
  );
}

const VOLUME = { key: 'search_volume', label: 'Searches a month', align: 'right', render: (r) => <VolumeCell keyword={r} /> };
const DIFFICULTY = { key: 'difficulty', label: 'Difficulty', align: 'right', render: (r) => <DifficultyCell keyword={r} /> };
const INTENT = { key: 'intent', label: 'Intent', render: (r) => (r.intent ? fmt.words(r.intent) : '') };

/** The question's footer: Close, then the button that spends (gated by its price) or the one that follows what was picked. */
function Footer({ onClose, busy, spend, follow }) {
  return (
    <div className="row end">
      <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
        Close
      </button>
      {follow ? (
        <button type="submit" className="btn btn-primary" disabled={busy || follow.disabled}>
          {busy && <Icon name="loader-circle" className="spin" />} {follow.label}
        </button>
      ) : (
        <PricedButton
          type="submit"
          press={spend.press}
          label={spend.label}
          icon={spend.icon}
          primary
          small={false}
          disabled={busy || spend.disabled}
        />
      )}
    </div>
  );
}

const followLabel = (n) => `Follow ${n ? plural(n) : 'the picked ones'}`;

/** Keywords suggested from what the website's own pages say. The recommended ones are picked in advance. */
export function Discover({ site, existing, onClose, onAdded }) {
  const prices = useSeoPrices(site.id);
  const price = prices.action('keyword_discover');
  const [out, setOut] = useState(null);
  const [failed, setFailed] = useState(null);
  const [picked, setPicked] = useState(new Set());
  const [finding, setFinding] = useState(false);
  const { run, busy } = useAct();
  const press = usePricedPress(prices, price);
  const taken = (r) => r.is_tracking || existing.includes(r.keyword);
  const discover = async () => {
    setFailed(null);
    setFinding(true);
    try {
      const body = await api.post(`/marketing/seo/sites/${site.id}/keywords/discover`, {});
      const items = listOf(body);
      setOut({ ...body, items });
      setPicked(new Set(items.filter((r) => r.recommended && !taken(r)).map((r) => r.keyword)));
      prices.reload();
    } catch (err) {
      setFailed(err);
    } finally {
      setFinding(false);
    }
  };
  const follow = async () => {
    const send = () => api.post(`/marketing/seo/sites/${site.id}/keywords`, { keywords: [...picked], source: 'discovery' });
    if (await run(send, `${plural(picked.size)} followed.`)) onAdded();
  };
  const items = out?.items || [];
  const needsAudit = failed?.status === 422;
  return (
    <Modal
      title="Find keywords from the website"
      hint={`The suggestions come from what the pages already talk about. ${costWords(price)} Following what you pick is free.`}
      onClose={onClose}
      onSubmit={items.length ? follow : () => press.run(discover)}
      busy={busy || finding}
      footer={
        <Footer
          onClose={onClose}
          busy={busy || finding}
          spend={{
            press,
            label: failed ? 'Try again' : out ? 'Find again' : 'Find keywords',
            icon: failed || out ? 'refresh-cw' : 'sparkles',
            disabled: needsAudit,
          }}
          follow={items.length ? { label: followLabel(picked.size), disabled: !picked.size } : null}
        />
      }
      wide
    >
      {!out && !failed && !finding && (
        <div className="se-ask" data-state="idle">
          <p>
            Nothing has started. A run reads the pages of the last audit, picks up to 20 keywords people search for, and reads their monthly
            searches. It starts on the button below, which carries its price.
          </p>
          <PriceNote press={press} />
        </div>
      )}
      {finding && (
        <>
          <p className="muted se-inline">
            <Icon name="loader-circle" className="spin" /> Reading the pages and picking keywords…
          </p>
          <Skeleton rows={5} cols={4} />
        </>
      )}
      {needsAudit && (
        <Empty icon="search-check" title="Run an audit first">
          {failed.message || 'The pages have to be read before keywords can be suggested from them. Run an audit, then come back.'}
        </Empty>
      )}
      {failed && !needsAudit && (
        <p className="se-bad" role="alert">
          The keywords could not be found: {failed.message}
        </p>
      )}
      {out && !items.length && (
        <Empty icon="sparkles" title="No suggestion">
          Not enough text was found on the pages to suggest keywords. Try the research from a word instead.
        </Empty>
      )}
      {items.length > 0 && (
        <>
          <p className="se-note">
            {out.waived
              ? 'No charge this time.'
              : Number.isFinite(Number(out.cost_cents))
                ? `This run used ${fmt.num(Math.round(out.cost_cents / 100))} credits.`
                : ''}
          </p>
          <PickTable
            label="Suggested keywords"
            rows={items}
            picked={picked}
            setPicked={setPicked}
            isTaken={taken}
            cols={[
              VOLUME,
              DIFFICULTY,
              INTENT,
              { key: 'reason', label: 'Why', render: (r) => <span className="se-wrap muted">{r.reason || ''}</span> },
            ]}
          />
          <div className="row">
            <PricedButton press={press} label="Find again" icon="refresh-cw" disabled={busy} onPress={discover} />
          </div>
        </>
      )}
    </Modal>
  );
}

/** Keywords around a word the person gives, with the figures measured where search data exists. */
export function Research({ site, existing, onClose, onAdded }) {
  const prices = useSeoPrices(site.id);
  const price = prices.action('keyword_research');
  const [seed, setSeed] = useState('');
  const [country, setCountry] = useState('');
  const [out, setOut] = useState(null);
  const [picked, setPicked] = useState(new Set());
  const { run, busy } = useAct();
  const press = usePricedPress(prices, price);
  const taken = (r) => existing.includes(r.keyword);
  const research = async () => {
    const body = { seed: seed.trim(), limit: 25, ...(country.trim() ? { country: country.trim().toUpperCase() } : {}) };
    const answer = await run(() => api.post(`/marketing/seo/sites/${site.id}/keywords/research`, body));
    if (!answer) return;
    const items = listOf(answer).length ? listOf(answer) : listOf(answer.suggestions);
    setOut({ ...answer, items });
    setPicked(new Set(items.filter((r) => !taken(r)).map((r) => r.keyword)));
    prices.reload();
  };
  const follow = async () => {
    const body = { keywords: [...picked], source: 'research', ...marketOf(out) };
    if (await run(() => api.post(`/marketing/seo/sites/${site.id}/keywords`, body), `${plural(picked.size)} followed.`)) onAdded();
  };
  const items = out?.items || [];
  return (
    <Modal
      title="Research keywords"
      hint={`Start from a word. Searches and difficulty are measured where search data exists; a figure the assistant guessed is marked as an estimate. ${costWords(price)} Following what you pick is free.`}
      onClose={onClose}
      onSubmit={items.length ? follow : () => seed.trim() && press.run(research)}
      busy={busy}
      footer={
        <Footer
          onClose={onClose}
          busy={busy}
          spend={{ press, label: 'Research', icon: 'search', disabled: !seed.trim() }}
          follow={items.length ? { label: followLabel(picked.size), disabled: !picked.size } : null}
        />
      }
      wide
    >
      <div className="se-modes">
        <Field label="A word to start from">
          <input className="input" autoFocus value={seed} onChange={(e) => setSeed(e.target.value)} placeholder="brunch by the harbor" />
        </Field>
        <Field label="Country" hint="Two letters, or the website's own.">
          <input
            className="input is-short"
            value={country}
            maxLength={2}
            onChange={(e) => setCountry(e.target.value.toUpperCase())}
            placeholder="US"
          />
        </Field>
      </div>
      <PriceNote press={press} />
      {busy && !out && <Skeleton rows={4} cols={4} />}
      {out && !items.length && (
        <Empty icon="lightbulb" title="No keyword was found">
          Try a broader word.
        </Empty>
      )}
      {items.length > 0 && (
        <PickTable
          label="Researched keywords"
          rows={items}
          picked={picked}
          setPicked={setPicked}
          isTaken={taken}
          cols={[VOLUME, DIFFICULTY, INTENT]}
        />
      )}
    </Modal>
  );
}

const MODES = [
  { id: 'seed', label: 'From a topic' },
  { id: 'domain', label: 'From a website' },
];
export const cleanDomain = (text) =>
  String(text || '')
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, '')
    .replace(/^www\./, '')
    .split(/[/?#]/)[0];
export const looksLikeDomain = (d) => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d);

/** Keyword ideas with measured figures, from a topic or from what another website is found for. */
export function Ideas({ site, onClose, onAdded }) {
  const prices = useSeoPrices(site.id);
  const price = prices.action('keyword_ideas');
  const [mode, setMode] = useState('seed');
  const [text, setText] = useState('');
  const [out, setOut] = useState(null);
  const [picked, setPicked] = useState(new Set());
  const { run, busy } = useAct();
  const press = usePricedPress(prices, price);
  const value = mode === 'domain' ? cleanDomain(text) : text.trim();
  const valid = mode === 'domain' ? looksLikeDomain(value) : value.length >= 2;
  const find = async () => {
    const answer = await run(() => api.post(`/marketing/seo/sites/${site.id}/keywords/ideas`, { [mode]: value, limit: 100 }));
    if (!answer) return;
    setOut({ ...itemOf(answer), items: listOf(answer) });
    setPicked(new Set());
    prices.reload();
  };
  const follow = async () => {
    const body = { keywords: [...picked], source: 'research', ...marketOf(out) };
    if (await run(() => api.post(`/marketing/seo/sites/${site.id}/keywords`, body), `${plural(picked.size)} followed.`)) onAdded();
  };
  const items = out?.items || [];
  return (
    <Modal
      title="Find keyword ideas"
      hint={`Ideas with measured monthly searches and difficulty. ${creditWords(price) ? `Each search is one look-up and costs ${creditWords(price)}.` : 'Each search uses credits.'} Following what you pick is free.`}
      onClose={onClose}
      onSubmit={items.length ? follow : () => valid && press.run(find)}
      busy={busy}
      footer={
        <Footer
          onClose={onClose}
          busy={busy}
          spend={{ press, label: 'Find ideas', icon: 'lightbulb', disabled: !valid }}
          follow={items.length ? { label: followLabel(picked.size), disabled: !picked.size } : null}
        />
      }
      wide
    >
      <Tabs items={MODES} value={mode} onChange={setMode} label="Where the ideas come from" />
      <Field label={mode === 'domain' ? 'A website, for example a competitor' : 'A topic or a first keyword'}>
        <input
          className="input"
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={mode === 'domain' ? 'example.com' : 'running shoes'}
        />
      </Field>
      <PriceNote press={press} />
      {busy && !items.length && <Skeleton rows={4} cols={4} />}
      {out && !items.length && !busy && (
        <Empty icon="lightbulb" title="No idea was found">
          Try a broader topic.
        </Empty>
      )}
      {items.length > 0 && (
        <>
          <PickTable
            label="Ideas"
            rows={items}
            picked={picked}
            setPicked={setPicked}
            isTaken={(r) => Boolean(r.tracked)}
            cols={[
              VOLUME,
              DIFFICULTY,
              {
                key: 'cpc_cents',
                label: 'Cost per click',
                align: 'right',
                render: (r) => (r.cpc_cents === null || r.cpc_cents === undefined ? '' : fmt.money(r.cpc_cents)),
              },
              INTENT,
            ]}
          />
          <div className="row">
            <PricedButton press={press} label="Search again" icon="search" disabled={!valid || busy} onPress={find} />
          </div>
        </>
      )}
    </Modal>
  );
}
