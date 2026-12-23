/**
 * DraftButton.jsx — "Draft it with <tool>": the person's own coding tool writes the words of a commit or of a pull
 * request, once and without a conversation (main/draft-text.js). They go into the fields for the person to change;
 * what stood there before can be put back.
 */
import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { call } from './desktop.js';
import './source-control.css';

/**
 * @param {{ channel: 'draft:commit'|'draft:pull', input: { id: string }, tools: { id: string, name: string }[],
 *   now: any, hasWords: boolean, disabled?: boolean, onDraft: (fields: any) => void }} props
 *   `tools`: the tools of this computer that can do it, the usual one first; `now`: the fields as they are, given
 *   back to `onDraft` when the person wants their own words again; `hasWords`: whether there are any
 */
export default function DraftButton({ channel, input, tools, now, hasWords, disabled = false, onDraft }) {
  const [picked, setPicked] = useState('');
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState(null);
  const [before, setBefore] = useState(null);
  const fields = useRef(null);
  fields.current = { now, hasWords }; // what the person typed while the tool was writing is kept as well
  const run = useRef(0); // the draft that is waited for: a stopped one that still answers is not taken
  const { id } = input;
  // the dialog closed: nobody waits for the words any more
  useEffect(
    () => () => {
      if (!run.current) return;
      run.current = 0;
      call('draft:cancel', id).catch(() => {});
    },
    [id],
  );
  const tool = tools.find((t) => t.id === picked) || tools[0];
  if (!tool) return null;

  const draft = async () => {
    const mine = Date.now();
    run.current = mine;
    setBusy(true);
    setWhy(null);
    setBefore(null);
    try {
      const made = await call(channel, { ...input, agent: tool.id });
      if (run.current !== mine) return;
      setBefore(fields.current.hasWords ? fields.current.now : null);
      onDraft(made);
    } catch (err) {
      if (run.current === mine) setWhy(err.message);
    } finally {
      if (run.current === mine) {
        run.current = 0;
        setBusy(false);
      }
    }
  };
  const stop = () => {
    run.current = 0;
    setBusy(false);
    call('draft:cancel', id).catch(() => {});
  };

  return (
    <div className="draft">
      <div className="draft-row">
        <button type="button" className="btn btn-sm" onClick={draft} disabled={busy || disabled}>
          <Icon name={busy ? 'loader-circle' : 'sparkles'} size={14} className={busy ? 'spin' : ''} />{' '}
          {busy ? `${tool.name} is writing` : `Draft it with ${tool.name}`}
        </button>
        {busy ? (
          <button type="button" className="btn btn-sm btn-ghost" onClick={stop}>
            Stop
          </button>
        ) : (
          tools.length > 1 && (
            <select
              className="select select-sm"
              aria-label="The tool that drafts it"
              value={tool.id}
              onChange={(e) => setPicked(e.target.value)}
            >
              {tools.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )
        )}
        {before && !busy && (
          <button
            type="button"
            className="link"
            onClick={() => {
              onDraft(before);
              setBefore(null);
            }}
          >
            Put my words back
          </button>
        )}
      </div>
      {why && (
        <p className="warn draft-why" role="alert">
          {why}
        </p>
      )}
    </div>
  );
}
