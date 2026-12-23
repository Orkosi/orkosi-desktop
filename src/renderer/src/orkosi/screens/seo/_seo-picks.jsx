/**
 * _seo-picks.jsx — the pick column and the "Follow the picked keywords" bar of every keyword list of the Competitors
 * tab (a website's ranking keywords, the keyword gap). `usePicks(site)` knows which keywords the website follows
 * already (shown as followed instead of a box), keeps what is picked across the lists, and sends the picks to be
 * followed in one go.
 *
 *   GET  /api/marketing/seo/sites/:id/keywords        what is followed
 *   POST /api/marketing/seo/sites/:id/keywords        `{ keywords, source: 'research' }`
 */
import { useCallback, useMemo, useState } from 'react';
import { api, listOf } from '../../api.js';
import { Badge, Icon, useAct, useLoad } from '../../kit.jsx';
import {
  keywordKey,
  keywordsToTrack,
  pickableRows,
  toggleAllPicked,
  togglePicked,
  trackedKeys,
  trackedSentence,
} from './_seo-explorer-model.js';
import './seo-b.css';

export function usePicks(site) {
  const base = `/marketing/seo/sites/${site.id}/keywords`;
  const keywords = useLoad(() => api.get(base, { limit: 200 }), [site.id]);
  const tracked = useMemo(() => trackedKeys(listOf(keywords.data)), [keywords.data]);
  const [picked, setPicked] = useState(() => new Set());
  const [sent, setSent] = useState(0);
  const [result, setResult] = useState(null);
  const { run, busy } = useAct();
  const track = useCallback(
    async (rows) => {
      const list = keywordsToTrack(picked, rows, tracked);
      if (!list.length) return;
      setSent(list.length);
      const out = await run(() => api.post(base, { keywords: list, source: 'research' }));
      if (!out) return;
      setResult(out.data || out);
      // only what was sent is unpicked: picks made in another list stay
      setPicked((p) => {
        const next = new Set(p);
        for (const keyword of list) next.delete(keywordKey(keyword));
        return next;
      });
      keywords.reload(true);
    },
    [picked, tracked, run, base, keywords],
  );
  return {
    tracked,
    picked,
    sent,
    result,
    busy,
    toggle: useCallback((keyword) => setPicked((p) => togglePicked(p, keyword)), []),
    toggleAll: useCallback((rows) => setPicked((p) => toggleAllPicked(p, rows, tracked)), [tracked]),
    track,
  };
}

/** The column of a keyword table: the header picks or clears the page, a row has a box or says it is followed. */
export function pickColumn(picks, rows) {
  const pickable = pickableRows(rows, picks.tracked);
  const count = pickable.filter((r) => picks.picked.has(keywordKey(r.keyword))).length;
  return {
    key: 'pick',
    width: '36px',
    label: (
      <input
        type="checkbox"
        aria-label="Pick every keyword of this page"
        checked={pickable.length > 0 && count === pickable.length}
        disabled={!pickable.length}
        onChange={() => picks.toggleAll(rows)}
      />
    ),
    render: (r) => {
      const key = keywordKey(r.keyword);
      if (picks.tracked.has(key))
        return (
          <Badge tone="info" status="followed">
            Followed
          </Badge>
        );
      return (
        <input type="checkbox" aria-label={`Pick ${r.keyword}`} checked={picks.picked.has(key)} onChange={() => picks.toggle(r.keyword)} />
      );
    },
  };
}

/** Under a table: how many are picked, the button that follows them, and what happened. */
export function TrackBar({ picks, rows }) {
  const chosen = keywordsToTrack(picks.picked, rows, picks.tracked);
  const words = chosen.length
    ? `${chosen.length} keyword${chosen.length === 1 ? '' : 's'} picked.`
    : picks.result
      ? trackedSentence(picks.result, picks.sent)
      : 'Pick keywords to follow their positions in the Keywords tab.';
  return (
    <div className="se-track" role="status">
      <span className="muted">{words}</span>
      <button type="button" className="btn btn-sm btn-primary" disabled={picks.busy || !chosen.length} onClick={() => picks.track(rows)}>
        <Icon name={picks.busy ? 'loader-circle' : 'plus'} className={picks.busy ? 'spin' : ''} /> Follow the picked keywords
      </button>
    </div>
  );
}
