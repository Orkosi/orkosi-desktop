/**
 * _tracking-health.jsx — can the ad networks tell who converted, and what is there to fix (GET /tracking/health).
 *
 * The panel opens with one number and one sentence, then the things to fix with one step each (the first is the
 * solid button), then each tag with what it delivers and what it carries. The score is Orkosi's own reading of the
 * events it stored, not a figure a network publishes, and the panel says so. Every sentence about a finding comes
 * from the server; nothing here changes a tag: a step opens the tag, the form for a new one, or the event log.
 */
import { Badge, Icon, Meter, Panel } from '../../kit.jsx';
import { isSet } from './_parts.jsx';
import { TAG_STATE, VERDICT, tagNumbers, tagSignals } from './_tracking-words.js';

function Share({ label, hint, value }) {
  const tone = !isSet(value) ? 'muted' : value >= 80 ? 'ok' : value >= 50 ? 'warn' : 'bad';
  return (
    <div className="adb-bar">
      <div className="adb-bar-head">
        <span>{label}</span>
        <strong>{isSet(value) ? `${value}%` : 'Not known yet'}</strong>
      </div>
      <Meter value={isSet(value) ? Number(value) : 0} of={100} tone={tone} />
      <span className="muted">{hint}</span>
    </div>
  );
}

function Fix({ fix, first, onStep }) {
  const high = fix.severity === 'high';
  return (
    <li>
      <div className="adb-rows-words">
        <span className="ad-inline">
          <Badge tone={high ? 'bad' : 'warn'}>{high ? 'Fix first' : 'Worth fixing'}</Badge>
          <strong>{fix.title}</strong>
        </span>
        <p>{fix.fact}</p>
      </div>
      {fix.action && (
        <div className="adb-rows-side">
          <button type="button" className={`btn btn-sm ${first ? 'btn-primary' : ''}`} onClick={() => onStep(fix.action)}>
            {fix.action.label}
          </button>
        </div>
      )}
    </li>
  );
}

function TagRow({ tag }) {
  const [tone, words] = TAG_STATE[tag.state] || ['muted', tag.state];
  const numbers = tagNumbers(tag);
  const signals = tagSignals(tag);
  return (
    <li data-tag={tag.id}>
      <div className="adb-rows-words">
        <span className="ad-inline">
          <strong>{tag.name}</strong>
          <span className="muted">on {tag.network_label}</span>
          <Badge tone={tone}>{words}</Badge>
        </span>
        {numbers && <p>{numbers}</p>}
        {signals.length > 0 && (
          <span className="muted">Carried by its conversions: {signals.map((s) => `${s.label} ${s.pct}%`).join(', ')}</span>
        )}
      </div>
    </li>
  );
}

/** @param {{ health: any, onStep: (action: any) => void }} props */
export default function TrackingHealth({ health, onStep }) {
  const tags = health?.tags || [];
  const fixes = health?.fixes || [];
  // (no tag and nothing advertised: the empty state of the pixels says what to do)
  if (!tags.length && !fixes.length) return null;
  const [tone, words] = VERDICT[health.verdict] || VERDICT.no_data;
  const days = Number(health.window_days) || 7;
  return (
    <Panel
      title="Tracking health"
      hint={`Of the sales, leads and sign-ups your site reported in the last ${days} ${days === 1 ? 'day' : 'days'}: how many reached the ad networks from the server, and how many they can match to a person. This is Orkosi's own reading of the events it stored, not a score the networks publish.`}
      actions={<Badge tone={tone}>{words}</Badge>}
    >
      <div className="ok-stack">
        <div className="adb-health">
          <div className="ok-stack">
            {isSet(health.score) && (
              <p className="adb-score">
                {health.score} <span className="muted">of 100</span>
              </p>
            )}
            <p>{health.summary}</p>
          </div>
          {health.conversions > 0 && (
            <div className="ok-stack">
              <Share
                label="Sent from the server"
                hint="A conversion only the visitor's browser reports is lost to ad blockers and iPhones."
                value={health.delivered_pct}
              />
              <Share
                label="Matched to a person"
                hint="It carried an email, a phone number, the click id of the ad or an account id."
                value={health.identified_pct}
              />
            </div>
          )}
        </div>
        {fixes.length > 0 ? (
          <div>
            <h4 className="adb-section">What to fix</h4>
            <ul className="adb-rows">
              {fixes.map((fix, i) => (
                <Fix key={`${fix.key}-${fix.action?.tag_id || ''}`} fix={fix} first={i === 0} onStep={onStep} />
              ))}
            </ul>
          </div>
        ) : (
          <p className="adb-clear">
            <Icon name="circle-check" /> Nothing needs fixing.
          </p>
        )}
        {tags.length > 0 && (
          <div>
            <h4 className="adb-section">Tag by tag</h4>
            <ul className="adb-rows">
              {tags.map((tag) => (
                <TagRow key={tag.id} tag={tag} />
              ))}
            </ul>
          </div>
        )}
      </div>
    </Panel>
  );
}
