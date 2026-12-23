/**
 * _social-compose-thread.jsx: what goes out under the post: the follow-up parts of a thread and a first comment.
 * Each network carries them its own way (a reply chain, comments under the post, or not at all), said in plain
 * words from GET /capabilities; a part over the limit of one of the selected networks is flagged there. Each part
 * and the first comment can wait before they are sent: a part counts from the part before it, the first comment
 * from the post. The offered waits come from _social-planning.js, the longest from the capabilities.
 */
import { Icon, Skeleton } from '../../kit.jsx';
import { Pick } from './_parts.jsx';
import { MediaField } from './_social-compose-media.jsx';
import {
  FIRST_COMMENT_WAIT_HELP,
  cleanDelay,
  delayOptions,
  emptyPart,
  partProblems,
  partWaitHelp,
  threadModeText,
  threadModes,
  tightestPartLimit,
} from './_social-planning.js';
import { countChars, platformLabel } from './_social-platforms.js';

function Problems({ items }) {
  if (!items.length) return null;
  return (
    <ul className="sc-problems" role="alert">
      {items.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}

/** "Wait before sending": how long one item waits (minutes; 0 = right away) and, in words, what that counts from. */
function Wait({ name, value, onChange, max, help }) {
  const minutes = cleanDelay(value);
  return (
    <div className="sc-wait">
      <span>Wait before sending</span>
      <Pick
        label={name}
        value={String(minutes)}
        onChange={(next) => onChange(cleanDelay(next))}
        options={delayOptions(max, minutes).map((o) => ({ id: String(o.value), label: o.label }))}
      />
      <span>{help}</span>
    </div>
  );
}

export function Thread({
  parts,
  onParts,
  firstComment,
  onFirstComment,
  firstCommentDelay = 0,
  onFirstCommentDelay,
  showFirstComment,
  onShowFirstComment,
  platforms,
  capabilities,
  capsLoading = false,
  onBusy,
}) {
  const maxParts = capabilities?.max_parts || 25;
  const limit = tightestPartLimit(platforms, capabilities);
  const modes = threadModes(platforms, capabilities);
  const active = parts.length > 0 || showFirstComment;
  const setPart = (index, patch) => onParts((cur) => cur.map((p, i) => (i === index ? { ...p, ...patch(p) } : p)));
  return (
    <div className="sc-block" aria-label="Thread and first comment">
      <div className="sc-block-head">
        <div>
          <h3>Thread and first comment</h3>
          <p className="muted">Extra parts and a comment posted right under your post.</p>
        </div>
        <span className="cm-actions">
          <button
            type="button"
            className="btn btn-sm"
            disabled={parts.length >= maxParts}
            onClick={() => onParts((cur) => [...cur, emptyPart()])}
          >
            <Icon name="list-plus" /> Add a part
          </button>
          {!showFirstComment && (
            <button type="button" className="btn btn-sm" onClick={() => onShowFirstComment(true)}>
              <Icon name="message-square-plus" /> Add a first comment
            </button>
          )}
        </span>
      </div>
      {active && !capabilities && capsLoading && <Skeleton lines={2} />}
      {active && capabilities && (
        <ul className="sc-lines">
          {['reply', 'comment', 'none']
            .filter((mode) => modes[mode].length)
            .map((mode) => (
              <li key={mode}>
                <strong>{modes[mode].map(platformLabel).join(', ')}</strong>: {threadModeText(mode)}
              </li>
            ))}
        </ul>
      )}
      {showFirstComment && (
        <div className="ok-stack sc-rule">
          <div className="sc-textarea-head">
            <span className="ok-field-label">First comment</span>
            <button
              type="button"
              className="icon-btn"
              aria-label="Remove the first comment"
              onClick={() => {
                onFirstComment('');
                onFirstCommentDelay?.(0);
                onShowFirstComment(false);
              }}
            >
              <Icon name="trash-2" />
            </button>
          </div>
          <textarea
            className="textarea input"
            rows={2}
            value={firstComment}
            aria-label="First comment"
            placeholder="For example the link, or the hashtags you keep out of the caption"
            onChange={(e) => onFirstComment(e.target.value)}
          />
          <Problems items={partProblems(firstComment, platforms, capabilities)} />
          {onFirstCommentDelay && (
            <Wait
              name="Wait before sending the first comment"
              value={firstCommentDelay}
              onChange={onFirstCommentDelay}
              max={capabilities?.max_delay_minutes}
              help={FIRST_COMMENT_WAIT_HELP}
            />
          )}
        </div>
      )}
      {parts.map((part, index) => {
        const problems = partProblems(part.text, platforms, capabilities);
        const used = Math.max(...platforms.map((id) => countChars(id, part.text)), part.text.length);
        return (
          <div key={index} className="ok-stack sc-rule" data-part={index + 2}>
            <div className="sc-textarea-head">
              <span className="ok-field-label">Part {index + 2}</span>
              <span className="cm-actions">
                {limit !== null && (
                  <span className={`sc-num ${problems.length ? 'is-over' : ''}`}>
                    {used}/{limit}
                  </span>
                )}
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Remove part ${index + 2}`}
                  onClick={() => onParts((cur) => cur.filter((_, i) => i !== index))}
                >
                  <Icon name="trash-2" />
                </button>
              </span>
            </div>
            <textarea
              className="textarea input"
              rows={3}
              value={part.text}
              aria-label={`Part ${index + 2}`}
              placeholder="What comes next?"
              onChange={(e) => setPart(index, () => ({ text: e.target.value }))}
            />
            <Problems items={problems} />
            <Wait
              name={`Wait before sending part ${index + 2}`}
              value={part.delayMinutes}
              onChange={(delayMinutes) => setPart(index, () => ({ delayMinutes }))}
              max={capabilities?.max_delay_minutes}
              help={partWaitHelp(index)}
            />
            <MediaField
              id={`part-${index}-media`}
              label={`Media of part ${index + 2}`}
              media={part.media}
              onChange={(update) => setPart(index, (p) => ({ media: update(p.media) }))}
              onBusy={onBusy}
              compact
            />
          </div>
        );
      })}
    </div>
  );
}
