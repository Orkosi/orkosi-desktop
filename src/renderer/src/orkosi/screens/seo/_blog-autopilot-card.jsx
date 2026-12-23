/**
 * _blog-autopilot-card.jsx — one line above the articles that says what autopilot is doing (off, on at which pace
 * and how far into the month, or waiting and why) and opens its settings. GET /api/marketing/blog/autopilot.
 */
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Failed, Icon, Skeleton, StatusBadge, useLoad } from '../../kit.jsx';
import { AUTOPILOT_BADGE, statusOf } from './_blog-autopilot.js';
import { useCreditWords } from './_blog-credits.js';

const longDay = (at) => {
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
};

/** @param {{ onOpen: () => void, reloadKey?: number }} props `onOpen` shows the Autopilot part of the blog */
export default function AutopilotCard({ onOpen, reloadKey = 0 }) {
  const { product } = useOrkosi();
  const credits = useCreditWords();
  const read = useLoad(() => api.get('/marketing/blog/autopilot', { product_slug: product.slug }), [product.slug, reloadKey]);
  if (read.error) return <Failed error={read.error} onRetry={read.reload} />;
  const state = itemOf(read.data);
  if (!state) return <Skeleton card height={54} />;
  const status = statusOf(state, { say: credits.say, day: longDay });
  const badge = AUTOPILOT_BADGE[status.key];
  return (
    <section className="bl-card" aria-label="Autopilot" data-autopilot={status.key}>
      <Icon name="bot" />
      <div className="bl-card-words">
        <h2>
          {status.title} <StatusBadge status={badge.status} label={badge.label} />
        </h2>
        <span className="muted">{status.detail}</span>
      </div>
      <button type="button" className="btn btn-sm" onClick={onOpen}>
        <Icon name="cog" /> Autopilot settings
      </button>
    </section>
  );
}
