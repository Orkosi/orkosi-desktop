/**
 * _blog-editor-side.jsx — the column beside the article, as the website lays it out: the article score as a ring
 * with its band and the figures it is made of; the address with its "host › blog › slug" preview; where the article
 * is published (its own blog first, then every connection it was sent to); how it shows up in a search result with
 * the fields that feed it; its picture, author and tags. Every limit is the server's (`limits`).
 *
 *   GET  /api/marketing/blog/:id/deliveries      POST /api/marketing/blog/deliveries/:id/retry
 */
import { api, listOf } from '../../api.js';
import { Badge, Field, Icon, Load, Out, Panel, Picture, Skeleton, StatusBadge, fmt, useAct, useLoad } from '../../kit.jsx';
import { BAND_WORDS, DOT_WORDS, metricRows, scoreBand } from './_blog-score.js';
import { articleUrlPreview, breadcrumbUrl, counter, searchPreview, slugPreview } from './_blog-helpers.js';
import { ACTION_WORDS, deliveryStatus, ownBlogStatus } from './_blog-rules.js';

/** A counter under a field: "12 of 70", in the tone of how far it is. */
function Count({ value, max, ideal }) {
  const c = counter(value, { max, ideal });
  if (!c.max && !ideal) return null;
  return <span className={`bl-count is-${c.tone}`}>{c.label}</span>;
}

/** A labelled control with its counter at the right of the label. */
function Counted({ label, value, max, ideal, hint, error, children }) {
  return (
    <Field
      label={
        <span className="bl-label">
          {label}
          <Count value={value} max={max} ideal={ideal} />
        </span>
      }
      hint={hint}
      error={error}
    >
      {children}
    </Field>
  );
}

const R = 44;
const RING = 2 * Math.PI * R;

/** The score ring: a 100 px ring that fills with the score, the number in its middle, the band beside the title. */
export function ScoreCard({ score, metrics }) {
  const value = Math.max(0, Math.min(100, Math.round(Number(score) || 0)));
  const band = BAND_WORDS[scoreBand(value)];
  return (
    <Panel title="Article score" actions={<Badge tone={band.tone}>{band.word}</Badge>} label="Article score">
      <div className="bl-score">
        <svg
          className="bl-ring"
          viewBox="0 0 100 100"
          role="meter"
          aria-label="Article score"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={value}
          aria-valuetext={`${value} out of 100, ${band.word.toLowerCase()}`}
        >
          <circle className="bl-ring-track" cx="50" cy="50" r={R} />
          <circle
            className="bl-ring-fill"
            cx="50"
            cy="50"
            r={R}
            strokeDasharray={RING}
            strokeDashoffset={RING * (1 - value / 100)}
            transform="rotate(-90 50 50)"
          />
          <text className="bl-ring-num" x="50" y="50" textAnchor="middle" dominantBaseline="central">
            {value}
          </text>
        </svg>
        <ul className="bl-metrics" aria-label="What the score is made of">
          {metricRows(metrics, (n) => fmt.num(n)).map((row) => (
            <li key={row.key} data-status={row.status}>
              <Icon name={row.icon} />
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <span className={`bl-dot is-${row.status}`} aria-hidden="true" />
              <span className="sr-only">, {DOT_WORDS[row.status]}</span>
            </li>
          ))}
        </ul>
      </div>
      <p className="se-note">Made from the text, the keyword, the headings, the pictures, the links and the address.</p>
    </Panel>
  );
}

/** The address of the article: the slug and what the link will read. */
export function AddressCard({ form, put, limits, blogUrl, published, problem }) {
  const made = slugPreview(form.slug || form.title, limits.slug);
  const address = articleUrlPreview(blogUrl, made);
  return (
    <Panel title="Address" label="Address">
      <Counted label="Last part of the link" value={form.slug} max={limits.slug} error={problem}>
        <input
          className="input mono"
          value={form.slug}
          placeholder={slugPreview(form.title, limits.slug) || 'article-address'}
          autoCapitalize="none"
          spellCheck={false}
          onChange={put('slug')}
        />
      </Counted>
      <p className="bl-crumb muted">
        <span>{address ? breadcrumbUrl(address) : 'Made from the title when left empty.'}</span>
        {address && published && <span>Changing it breaks links already shared.</span>}
      </p>
    </Panel>
  );
}

function WhereRow({ name, detail, status, problem, url, onRetry, busy }) {
  return (
    <li className="bl-where-row">
      <div className="bl-where-head">
        <span className="bl-where-name">{name}</span>
        <StatusBadge status={status.key} label={status.label} />
      </div>
      {detail && <span className="muted">{detail}</span>}
      {problem && <span className="muted">{problem}</span>}
      {url && <Out href={url}>Open the article</Out>}
      {onRetry && (
        <div>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={onRetry} aria-label={`Try again: ${name}`}>
            <Icon name="rotate-ccw" /> Try again
          </button>
        </div>
      )}
    </li>
  );
}

/** Where ONE article went: the product's own blog first, then every connection it was sent to. */
export function WhereCard({ article, onManage }) {
  const key = `${article.status}:${article.updated_at}`;
  const read = useLoad(() => api.get(`/marketing/blog/${article.id}/deliveries`), [article.id, key]);
  const { run, busy } = useAct();
  const own = ownBlogStatus(article);
  const again = async (d) => {
    if (await run(() => api.post(`/marketing/blog/deliveries/${d.id}/retry`, {}), 'It is being sent again.')) read.reload(true);
  };
  return (
    <Panel title="Where it is published" label="Where it is published">
      <ul className="bl-where">
        <WhereRow name="Your site's blog" status={own} problem={own.problem} url={own.live ? article.url : null} />
        <Load state={read} skeleton={<Skeleton lines={2} />}>
          {(body) =>
            listOf(body).map((d) => (
              <WhereRow
                key={d.id}
                name={d.name}
                detail={[d.label, ACTION_WORDS[d.action]].filter(Boolean).join(' · ')}
                status={deliveryStatus(d)}
                problem={d.status !== 'delivered' && d.status !== 'removed' ? d.error : null}
                url={d.status === 'delivered' ? d.url : null}
                onRetry={d.status === 'failed' ? () => again(d) : null}
                busy={busy}
              />
            ))
          }
        </Load>
      </ul>
      {read.data !== undefined && !listOf(read.data).length && (
        <p className="se-note">
          {article.status === 'published'
            ? 'It was not sent anywhere else.'
            : 'Once published, it is also sent to every connection that is switched on.'}
        </p>
      )}
      {onManage && (
        <div>
          <button type="button" className="btn btn-sm" onClick={onManage}>
            Manage where articles go
          </button>
        </div>
      )}
    </Panel>
  );
}

/** How the article shows up in a search result, and the fields that feed it. */
export function SearchCard({ form, put, limits, problems, url, siteName }) {
  const preview = searchPreview(form, { url, siteName });
  const keyword = String(form.primary_keyword || '')
    .trim()
    .toLowerCase();
  const inTitle =
    keyword &&
    String(form.meta_title || form.title || '')
      .toLowerCase()
      .includes(keyword);
  return (
    <Panel title="For search engines" label="For search engines">
      <div className="se-snippet" aria-label="The search result">
        <span className="muted">{preview.url || 'Your site › blog › article address'}</span>
        <strong>{preview.title || 'The title of your article'}</strong>
        <span>{preview.description || 'A short description of the article appears here.'}</span>
      </div>
      <Counted
        label="Title in the results"
        value={form.meta_title}
        max={limits.meta_title}
        ideal={limits.meta_title_ideal}
        hint="Left empty, the title is used."
        error={problems.meta_title}
      >
        <input className="input" value={form.meta_title} onChange={put('meta_title')} />
      </Counted>
      <Counted
        label="Description in the results"
        value={form.meta_description}
        max={limits.meta_description}
        hint="Left empty, the summary is used."
        error={problems.meta_description}
      >
        <textarea className="input" rows={3} value={form.meta_description} onChange={put('meta_description')} />
      </Counted>
      <Counted
        label="Keyword to be found for"
        value={form.primary_keyword}
        max={limits.primary_keyword}
        hint={
          keyword
            ? inTitle
              ? 'The title has this keyword.'
              : 'The title does not have this keyword yet.'
            : 'The phrase you want this article to be found for.'
        }
        error={problems.primary_keyword}
      >
        <input className="input" value={form.primary_keyword} onChange={put('primary_keyword')} />
      </Counted>
      <Field
        label="Picture when shared"
        hint="Shown when the article is shared. Left empty, the cover is used."
        error={problems.og_image_url}
      >
        <input className="input" type="url" placeholder="https://" value={form.og_image_url} onChange={put('og_image_url')} />
      </Field>
      <Field
        label="Original address"
        hint="Only when it was first published somewhere else. Left empty, search engines read the article's own address."
        error={problems.canonical_url}
      >
        <input
          className="input"
          type="url"
          placeholder={url || 'The address of this article'}
          value={form.canonical_url}
          onChange={put('canonical_url')}
        />
      </Field>
    </Panel>
  );
}

/** The cover, the author and the tags. */
export function PictureCard({ form, put, tagText, onTags, limits, problems, onPick, onRemove }) {
  return (
    <Panel title="Picture, author and tags" label="Picture, author and tags">
      {form.cover_image_url ? (
        <div className="bl-cover">
          <Picture src={form.cover_image_url} alt="The picture of the article" className="se-cover" />
          <button type="button" className="btn btn-sm" onClick={onRemove}>
            <Icon name="trash-2" /> Remove it
          </button>
        </div>
      ) : (
        <button type="button" className="bl-cover-slot" onClick={onPick}>
          <Icon name="cloud-upload" size={20} /> Choose a picture
        </button>
      )}
      {form.cover_image_url && (
        <div>
          <button type="button" className="btn btn-sm" onClick={onPick}>
            <Icon name="image" /> Choose a picture
          </button>
        </div>
      )}
      {/* (a picture pasted in is kept as its bytes: that is not an address a person reads) */}
      <Field
        label="Or its address"
        hint={/^data:/i.test(form.cover_image_url || '') ? 'A pasted picture. Type an address to use one from the web instead.' : undefined}
        error={problems.cover_image_url}
      >
        <input
          className="input"
          type="url"
          placeholder="https://"
          value={/^data:/i.test(form.cover_image_url || '') ? '' : form.cover_image_url}
          onChange={put('cover_image_url')}
        />
      </Field>
      <Counted label="Author" value={form.author_name} max={limits.author_name} error={problems.author_name}>
        <input className="input" value={form.author_name} onChange={put('author_name')} />
      </Counted>
      <Field label="Tags" hint={`With commas between them${limits.tags ? `, ${limits.tags} at most` : ''}.`} error={problems.tags}>
        <input className="input" value={tagText} onChange={(e) => onTags(e.target.value)} />
      </Field>
    </Panel>
  );
}
