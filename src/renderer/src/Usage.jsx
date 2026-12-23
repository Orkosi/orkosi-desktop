/**
 * Usage.jsx — how much the coding tools were used on this computer, day by day (main/usage.js): the counts the
 * tools write into their own conversation files. Counts of tokens, never money: what they cost is between the
 * person and whoever they have the tool from.
 */
import { useEffect, useState } from 'react';
import { call } from './desktop.js';
import { Dialog } from './Dialogs.jsx';

const short = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });
const exact = new Intl.NumberFormat();
const day = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

/** A count: short to read, exact on the pointer. */
function Count({ n }) {
  return (
    <td className="num" title={exact.format(n)}>
      {n ? short.format(n) : '–'}
    </td>
  );
}

const COLUMNS = [
  ['answers', 'Answers', 'How many times the tool answered'],
  ['input', 'Sent', 'New words sent to the tool, in tokens'],
  ['cacheRead', 'Read again', 'What the tool read again from what it already held, in tokens'],
  ['output', 'Written', 'What the tool wrote, in tokens'],
];

/** @param {{ allAgents: any[], onClose: () => void }} props */
export default function Usage({ allAgents, onClose }) {
  const [days, setDays] = useState(30);
  const [use, setUse] = useState(null);
  const [failed, setFailed] = useState('');
  const tool = (id) => allAgents.find((a) => a.id === id)?.name || id;
  // what was sent and what was written into the tool's own memory of the conversation are both "sent"
  const sums = (s) => ({ ...s, input: s.input + s.cacheWrite });

  useEffect(() => {
    let live = true;
    setUse(null);
    setFailed('');
    call('usage:read', { days })
      .then((now) => live && setUse(now))
      .catch((err) => live && setFailed(err.message));
    return () => {
      live = false;
    };
  }, [days]);

  const most = use ? Math.max(1, ...use.days.flatMap((d) => Object.values(d.tools).map((t) => t.output))) : 1;
  const head = (
    <tr>
      {COLUMNS.map(([key, words, means]) => (
        <th key={key} className="num" title={means}>
          {words}
        </th>
      ))}
    </tr>
  );
  return (
    <Dialog label="Usage" wide onClose={onClose}>
      <h2>How much your coding tools were used</h2>
      <p className="muted">
        Counted from the records Claude Code and Codex keep on this computer, in every folder, whether started here or not. These are
        tokens, not money: what they cost depends on how you have the tool.
      </p>
      <div className="row">
        <select className="input select" aria-label="Days" value={days} onChange={(event) => setDays(Number(event.target.value))}>
          <option value={7}>The last 7 days</option>
          <option value={30}>The last 30 days</option>
          <option value={90}>The last 90 days</option>
        </select>
      </div>
      <div className="usage">
        {failed ? (
          <p className="muted">{failed}</p>
        ) : !use ? (
          <p className="muted">Counting… a long conversation takes a moment the first time.</p>
        ) : use.days.length === 0 ? (
          <p className="muted">
            {use.partial
              ? 'The records are long: counting them took too long. Try fewer days.'
              : 'No coding tool wrote a record in these days.'}
          </p>
        ) : (
          <>
            {use.partial && (
              <p className="warn">Some long records were not counted: reading them took too long. Open this again to go on.</p>
            )}
            <table className="usage-table" aria-label="In all">
              <thead>
                <tr>
                  <th>In all</th>
                  {head.props.children}
                </tr>
              </thead>
              <tbody>
                {Object.entries(use.total).map(([id, t]) => (
                  <tr key={id}>
                    <td>{tool(id)}</td>
                    {COLUMNS.map(([key]) => (
                      <Count key={key} n={sums(t)[key]} />
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <table className="usage-table" aria-label="By day">
              <thead>
                <tr>
                  <th>Day</th>
                  <th>Tool</th>
                  {head.props.children}
                  <th aria-hidden="true" />
                </tr>
              </thead>
              <tbody>
                {use.days.flatMap((d) =>
                  Object.entries(d.tools).map(([id, t], n) => (
                    <tr key={`${d.day}:${id}`}>
                      <td>{n === 0 ? day(d.day) : ''}</td>
                      <td>{tool(id)}</td>
                      {COLUMNS.map(([key]) => (
                        <Count key={key} n={sums(t)[key]} />
                      ))}
                      <td className="usage-bar">
                        <progress max={most} value={t.output} aria-label="Written, beside the busiest day" />
                      </td>
                    </tr>
                  )),
                )}
              </tbody>
            </table>
            <table className="usage-table" aria-label="By model">
              <thead>
                <tr>
                  <th>Model</th>
                  <th>Tool</th>
                  {head.props.children}
                </tr>
              </thead>
              <tbody>
                {use.models.map((m) => (
                  <tr key={`${m.tool}:${m.model}`}>
                    <td className="mono">{m.model}</td>
                    <td>{tool(m.tool)}</td>
                    {COLUMNS.map(([key]) => (
                      <Count key={key} n={sums(m)[key]} />
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="muted">
              {use.files} record{use.files === 1 ? '' : 's'} read, since {day(use.since)}.
            </p>
          </>
        )}
      </div>
      <div className="row end">
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Close
        </button>
      </div>
    </Dialog>
  );
}
