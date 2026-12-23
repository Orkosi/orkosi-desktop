/**
 * _seo-plan-item.jsx — one fix of the SEO action plan as a unit to scan, open, act on and tick off; and the titles
 * and descriptions the plan suggests, now against suggested, each with its length and a button that copies it.
 */
import { Badge, Copy, Icon, Out, Panel } from '../../kit.jsx';
import { EFFORT_TIME, LEVEL_WORDS, lengthNote, pathOf } from './_seo-plan-model.js';

/** The id of a fix's row in the page, so the main button can bring it into view. */
export const itemDomId = (id) => `seo-plan-item-${String(id).replace(/[^a-z0-9]+/gi, '-')}`;

const LevelTag = ({ kind, level }) =>
  level ? (
    <Badge
      tone={
        kind === 'impact'
          ? level === 'high'
            ? 'ok'
            : level === 'medium'
              ? 'info'
              : 'muted'
          : level === 'low'
            ? 'ok'
            : level === 'high'
              ? 'warn'
              : 'muted'
      }
    >
      {kind === 'impact' ? 'Impact' : 'Effort'}: {LEVEL_WORDS[level]}
    </Badge>
  ) : null;

/**
 * Closed, a line: the box to tick, what to do, how much it brings and how much work it is, the first words of why.
 * Open: why it matters, how to do it as steps, how long it takes, the pages to change, and its own actions.
 */
export function PlanItem({ item, done, open, onOpenChange, onToggleDone, brief, rewrites = 0, onSeeRewrites, onOpenTab }) {
  const first = item.pages[0];
  return (
    <li id={itemDomId(item.id)} className={`se-fix ${done ? 'is-done' : ''}`} data-plan-item={item.id} data-done={done ? 'true' : 'false'}>
      <div className="se-fix-head">
        <input type="checkbox" className="se-fix-box" checked={done} onChange={onToggleDone} aria-label={`Done: ${item.title}`} />
        <div className="se-fix-main">
          <button type="button" className="se-fix-title" aria-expanded={open} onClick={() => onOpenChange(!open)}>
            <span className={done ? 'is-struck' : ''}>{item.title}</span>
            <Icon name={open ? 'chevron-up' : 'chevron-down'} />
          </button>
          <div className="se-inline">
            {done && <Badge tone="ok">Done</Badge>}
            <LevelTag kind="impact" level={item.impact} />
            <LevelTag kind="effort" level={item.effort} />
          </div>
          {!open && item.why && <p className="muted se-fix-why">{item.why}</p>}
          {open && (
            <div className="se-fix-body">
              <dl className="se-fix-facts">
                {item.why && (
                  <div>
                    <dt>Why it matters</dt>
                    <dd>{item.why}</dd>
                  </div>
                )}
                {item.steps.length > 0 && (
                  <div>
                    <dt>How to do it</dt>
                    <dd>
                      {item.steps.length > 1 ? (
                        <ol className="se-steps">
                          {item.steps.map((step) => (
                            <li key={step}>{step}</li>
                          ))}
                        </ol>
                      ) : (
                        item.steps[0]
                      )}
                      {item.meta && rewrites > 0 && onSeeRewrites && (
                        <p className="muted se-line">
                          A title and a description are already written for {rewrites} {rewrites === 1 ? 'page' : 'pages'}.{' '}
                          <button type="button" className="btn btn-sm btn-ghost" onClick={onSeeRewrites}>
                            See the page rewrites
                          </button>
                        </p>
                      )}
                    </dd>
                  </div>
                )}
                {item.effort && (
                  <div>
                    <dt>How long it takes</dt>
                    <dd>{EFFORT_TIME[item.effort]}</dd>
                  </div>
                )}
                {item.pages.length > 0 && (
                  <div>
                    <dt>
                      {item.pages.length} {item.pages.length === 1 ? 'page to change' : 'pages to change'}
                    </dt>
                    <dd>
                      <ul className="se-aff-list">
                        {item.pages.map((u) => (
                          <li key={u}>
                            <Out href={u}>{pathOf(u)}</Out>
                          </li>
                        ))}
                      </ul>
                    </dd>
                  </div>
                )}
              </dl>
              <div className="se-fix-actions">
                <Copy text={brief} label="Copy the fix" />
                {first && <Out href={first}>Open the page</Out>}
                {item.meta && onOpenTab && (
                  <button type="button" className="btn btn-sm" onClick={() => onOpenTab('meta')}>
                    <Icon name="file-text" /> Open Meta tags
                  </button>
                )}
                <button type="button" className="btn btn-sm" onClick={onToggleDone}>
                  <Icon name="check" /> {done ? 'Mark as not done' : 'Mark as done'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

const FIT_WORDS = { short: 'too short', long: 'too long, search results cut it' };

function Length({ kind, text }) {
  const { count, fit } = lengthNote(kind, text);
  return (
    <span className={`se-note ${fit === 'long' || fit === 'short' ? 'se-warn' : ''}`}>
      {count} {count === 1 ? 'character' : 'characters'}
      {FIT_WORDS[fit] ? `, ${FIT_WORDS[fit]}` : ''}
    </span>
  );
}

/** One text of a page: what it is now (when the audit read it) and the suggestion. */
function RewriteField({ kind, label, current, next }) {
  const knownNow = current !== undefined && current !== null;
  return (
    <div className="se-rewrite" data-rewrite={kind}>
      <h5 className="se-note">{label}</h5>
      {knownNow && (
        <p className="se-line muted">
          <span className="se-note">Now </span>
          {current ? <del>{current}</del> : 'Not set'} {current ? <Length kind={kind} text={current} /> : null}
        </p>
      )}
      {next ? (
        <div className="se-suggested">
          <p className="se-line">
            <span className="se-note">Suggested </span>
            {next}
          </p>
          <div className="se-bar">
            <Length kind={kind} text={next} />
            <Copy text={next} />
          </div>
        </div>
      ) : (
        <p className="se-line muted">No change suggested.</p>
      )}
    </div>
  );
}

/** The titles and descriptions the plan suggests, one page under the other. */
export function PageRewrites({ id, rewrites, onOpenTab }) {
  return (
    <div id={id}>
      <Panel
        title={`Page rewrites (${rewrites.length})`}
        hint="A better title and description for the pages that need them most. Search results show about 60 characters of a title and 160 of a description. Copy a suggestion into your website, or write and save it under Meta tags."
        actions={
          onOpenTab && (
            <button type="button" className="btn btn-sm" onClick={() => onOpenTab('meta')}>
              <Icon name="file-text" /> Open Meta tags
            </button>
          )
        }
      >
        <ul className="se-list se-rewrites">
          {rewrites.map((r, i) => (
            <li key={`${r.url}-${i}`}>
              <div className="se-rewrite-page">
                <Out href={r.url}>{pathOf(r.url)}</Out>
                <div className="se-rewrite-pair">
                  <RewriteField kind="title" label="Title" current={r.current_title} next={r.title} />
                  <RewriteField kind="description" label="Description" current={r.current_description} next={r.description} />
                </div>
              </div>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
