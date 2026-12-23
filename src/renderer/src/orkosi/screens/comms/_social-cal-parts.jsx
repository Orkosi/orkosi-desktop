/**
 * _social-cal-parts.jsx — what the Social calendar and the Posts list share beyond the kit: a menu of actions under
 * one button, the coloured tags of a post as dots, the filter by tag, and the two reads behind them.
 * Routes (`/marketing/social`): GET /tags?product=, GET /post-tags?post_ids=.
 */
import { useEffect, useRef, useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Icon, useLoad } from '../../kit.jsx';
import { SOCIAL } from './_social-compose.jsx';
import { liveTagIds, postIdsOf, postMatchesTags, tagColorClass, tagsOfPost, toggleId } from './_social-cal-list.js';
import './social-cal-list.css';

/** Closes something when the pointer lands outside `box` or Escape is pressed. */
function useAway(box, open, close) {
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => !box.current?.contains(e.target) && close();
    const key = (e) => e.key === 'Escape' && close();
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', key);
    };
  }, [box, open, close]);
}

/**
 * One small button that opens a short list of actions: `items` is `[{ id, label, icon, do, danger }]`, `null`
 * between two of them draws a line. `label` names the button for a screen reader (the icon stands alone).
 */
export function Menu({ label, items, disabled = false, busy = false, icon = 'ellipsis', children }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useAway(box, open, () => setOpen(false));
  const shown = items.filter((item, i) => item !== null || (i > 0 && i < items.length - 1));
  if (!shown.some(Boolean)) return null;
  return (
    <span className="sc-menu" ref={box}>
      <button
        type="button"
        className="icon-btn"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled || busy}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(!open);
        }}
      >
        <Icon name={busy ? 'loader-circle' : icon} className={busy ? 'spin' : ''} />
      </button>
      {open && (
        <span className="sc-menu-list" role="menu" aria-label={label}>
          {children}
          {shown.map((item, i) =>
            item === null ? (
              <span key={`sep-${i}`} className="is-sep" role="separator" />
            ) : (
              <button
                key={item.id || item.label}
                type="button"
                role="menuitem"
                className={item.danger ? 'is-danger' : ''}
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                  item.do();
                }}
              >
                {item.icon && <Icon name={item.icon} size={14} />} {item.label}
              </button>
            ),
          )}
        </span>
      )}
    </span>
  );
}

/**
 * The tags of a post as small coloured dots, where there is no room for names (a calendar chip, a row of the list).
 * Colour is never the only signal: each dot carries the tag's name for the pointer and for a screen reader. While
 * the tags of the post are still being read a small bone holds the place: "no tags" is only said once it is known.
 */
export function TagDots({ tags = [], loading = false, max = 5 }) {
  if (loading && !tags.length) return <span className="ok-bone sc-tag-bone" data-state="loading" aria-hidden="true" />;
  if (!tags.length) return null;
  const shown = tags.slice(0, max);
  const rest = tags.slice(max);
  return (
    <span className="sc-tags" data-tags={tags.length}>
      {shown.map((tag) => (
        <span key={tag.id} className={`sc-tag ${tagColorClass(tag.color)}`} title={tag.name} role="img" aria-label={`Tag: ${tag.name}`} />
      ))}
      {rest.length > 0 && (
        <span className="muted" title={rest.map((t) => t.name).join(', ')}>
          +{rest.length}
        </span>
      )}
    </span>
  );
}

/**
 * Shows only the posts that carry some tags: a button ("Tags", with how many are picked) opens the list to tick.
 * A post passes when it carries ANY picked tag. Nothing is drawn once the answer is "no tags": there is nothing to
 * filter by. `tagging` is what `useTags` answers.
 */
export function TagFilter({ tagging }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useAway(box, open, () => setOpen(false));
  const { tags, value, onChange, loading } = tagging;
  if (loading && !tags.length) return <span className="ok-bone sc-tag-bone" data-state="loading" aria-hidden="true" />;
  if (!tags.length) return null;
  const picked = liveTagIds(value, tags);
  const names = tags.filter((t) => picked.includes(Number(t.id))).map((t) => t.name);
  return (
    <span className="sc-menu" ref={box}>
      <button
        type="button"
        className="btn btn-sm"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={names.length ? `Tags: showing posts tagged ${names.join(' or ')}` : 'Tags: show posts by tag'}
        onClick={() => setOpen(!open)}
      >
        <Icon name="tag" /> Tags
        {picked.length > 0 && <span className="ok-count">{picked.length}</span>}
      </button>
      {open && (
        <span className="sc-menu-list" role="group" aria-label="Tags to show posts of">
          <span className="muted">Show the posts that carry any of the tags you tick.</span>
          {tags.map((tag) => (
            <label key={tag.id}>
              <input type="checkbox" checked={picked.includes(Number(tag.id))} onChange={() => onChange(toggleId(picked, tag.id))} />
              <span className={`sc-tag ${tagColorClass(tag.color)}`} aria-hidden="true" />
              {tag.name}
            </label>
          ))}
          {picked.length > 0 && (
            <>
              <span className="is-sep" role="separator" />
              <button type="button" onClick={() => onChange([])}>
                Show all posts
              </button>
            </>
          )}
        </span>
      )}
    </span>
  );
}

/**
 * The tags of the product and which of them each of `posts` carries, with the filter of a list:
 * `{ tags, map, value, onChange, loading, isPending(postId), tagsOf(postId), matches(postId), reload }`.
 * `loading` is true until the product's tags arrived once; `isPending(id)` while that post was never in an answer.
 */
export function useTags(posts) {
  const { product } = useOrkosi();
  const all = useLoad(() => api.get(`${SOCIAL}/tags`, { product: product.slug }), [product.slug]);
  const ids = postIdsOf(posts);
  const key = ids.join(',');
  const mine = useLoad(
    async () => ({ asked: ids.map(String), map: itemOf(await api.get(`${SOCIAL}/post-tags`, { post_ids: key })) || {} }),
    [key],
    {
      skip: !key,
    },
  );
  const [picked, setPicked] = useState([]);
  const tags = listOf(all.data);
  const map = mine.data?.map || {};
  const firstRead = all.data === undefined && all.loading;
  const pending = Boolean(key) && mine.data === undefined && !mine.error;
  const value = liveTagIds(picked, tags);
  return {
    tags,
    map,
    value,
    onChange: setPicked,
    loading: firstRead,
    isPending: (postId) => firstRead || (pending && !(mine.data?.asked || []).includes(String(Number(postId)))),
    tagsOf: (postId) => tagsOfPost(postId, map, tags),
    matches: (postId) => postMatchesTags(postId, value, map),
    reload: () => Promise.all([all.reload(true), key ? mine.reload(true) : null]),
  };
}
