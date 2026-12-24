/**
 * r2-brand-ideas.jsx — Create for my brand's lead-in cards and idea strip (round two, branch r2-brand): the two other
 * ways in (the design canvas, a page of the website that opens in the browser; Creative that converts), and eight
 * ready-made ideas per studio, each opened on the studio with its brief and shape already written. The price of an
 * idea is said on it; the studio asks before it charges.
 */
import { call } from '../../../desktop.js';
import { useOrkosi } from '../../context.js';
import { Icon } from '../../kit.jsx';
import { webPathOfLeftOut } from '../../nav.js';
import { upTo } from './_requests.js';
import { ideasFor, openingOf } from './r2-brand-ideas.js';
import './r2-brand-creative.css';

const WAYS = [
  {
    id: 'canvas',
    web: 'brand-canvas', // (drawing on a board happens in the browser: the website's page, not a screen of the app)
    icon: 'pen-tool',
    title: 'Design canvas',
    words:
      "A white board with an assistant: import a competitor's ad, remove a background, and ask for an ad or a clip on the engine you choose.",
    press: 'Open the canvas in your browser',
  },
  {
    id: 'converts',
    page: 'brand-converts',
    icon: 'megaphone',
    title: 'Creative that converts',
    words: 'Twenty picture and clip templates. Pick one, pick a format, and it is made in your brand.',
    press: 'Open Creative that converts',
    primary: true,
  },
];

/** The two other ways in, as cards */
export function LeadIns() {
  const { go, origin, product } = useOrkosi();
  const open = (w) => (w.web ? call('open:external', `${origin}${webPathOfLeftOut(w.web, product)}`).catch(() => {}) : go(w.page));
  return (
    <div className="r2i-ways">
      {WAYS.map((w) => (
        <div key={w.id} className="r2i-way" data-way={w.id}>
          <span className="r2i-way-icon">
            <Icon name={w.icon} size={18} />
          </span>
          <span className="r2i-way-words">
            <strong>{w.title}</strong>
            <span className="muted">{w.words}</span>
          </span>
          <button type="button" className={`btn btn-sm ${w.primary ? 'btn-primary' : ''}`} onClick={() => open(w)}>
            {w.press} <Icon name={w.web ? 'external-link' : 'arrow-right'} size={12} />
          </button>
        </div>
      ))}
    </div>
  );
}

/** Eight ideas for a studio, as a strip; a press opens the studio on the idea */
export function IdeaStrip({ kind, options }) {
  const { go } = useOrkosi();
  const ideas = ideasFor(kind, options);
  if (!ideas.length) return null;
  const page = kind === 'video' ? 'video-generation' : 'image-generation';
  return (
    <div
      className="r2i-strip"
      role="list"
      aria-label={kind === 'video' ? 'Ideas for a clip' : 'Ideas for a picture'}
      data-ideas={ideas.length}
    >
      {ideas.map((idea) => (
        <button
          key={idea.id}
          type="button"
          role="listitem"
          className="r2i-idea"
          data-idea={idea.id}
          onClick={() => go(page, openingOf(idea))}
          title={idea.prompt}
        >
          <span className="r2i-idea-top">
            <Icon name={kind === 'video' ? 'clapperboard' : 'lightbulb'} size={14} />
            <span className="muted">{upTo(idea.credits) || 'your own brief'}</span>
          </span>
          <strong>{idea.title}</strong>
          <span className="muted">{idea.detail}</span>
        </button>
      ))}
    </div>
  );
}
