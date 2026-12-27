/**
 * ModelPicker.jsx — the model of a conversation, as one button in the message box ("Fable 5.2 High", with the mark
 * of its tool) and one panel: a search across every installed tool's models, a rail with one mark per tool, the
 * chosen tool's models with the one in use ticked, a slider for how hard it thinks with one stop per level the model
 * really takes, and a Fast switch only where the tool really has such a mode. Every list comes from the tool itself
 * (main/tool-models.js); a tool that cannot list its models shows the one it is set to and the words "chosen in the
 * tool". What a choice does to the conversation is the parent's to say (model-choice.js): nothing here pretends.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { ToolIcon } from './ToolIcon.jsx';
import { buttonWords, levelWords, modelOf, searchModels } from './model-choice.js';
import './model-picker.css';

/**
 * @param {{ tools: { id: string, name: string, models?: object[], source?: string, current?: string|null,
 *   fast?: { available: boolean, reason: string|null }, line?: string|null, loading?: boolean }[],
 *   value: { tool: string, model: string|null, effort: string|null, fast: boolean },
 *   onChoose: (next: { tool: string, model: string|null, effort: string|null, fast: boolean }) => void,
 *   onOpen?: () => void, disabled?: boolean }} props
 *   `tools`: the tools installed on this computer, the conversation's own first. `onOpen`: the panel opened (the
 *   lists are asked for then).
 */
export default function ModelPicker({ tools, value, onChoose, onOpen, disabled = false }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [viewing, setViewing] = useState(value.tool); // the tool whose models are listed
  const [at, setAt] = useState(0); // the row the keys are on
  const wrap = useRef(null);
  const button = useRef(null);
  const search = useRef(null);
  const list = useRef(null);
  const tool = tools.find((t) => t.id === value.tool) || tools[0] || null;
  const shown = tools.find((t) => t.id === viewing) || tool;
  const chosen = modelOf(tool, value.model) || modelOf(tool, tool?.current);
  const words = buttonWords({ tool, value: value.model, effort: value.effort, current: tool?.current });

  // the rows of the list: a search runs across every tool; else the viewed tool's models (or what it is set to)
  const rows = useMemo(() => {
    if (query.trim()) return searchModels(tools, query);
    if (!shown) return [];
    if (shown.models?.length) return shown.models.map((m) => ({ tool: shown, model: m }));
    return shown.current
      ? [{ tool: shown, model: { value: shown.current, name: shown.current, about: '', efforts: [], fast: false }, own: true }]
      : [];
  }, [tools, shown, query]);

  // where the panel fits: over the button while there is room, under it on a short window with more room below;
  // `room` is the height it may take, so a long list scrolls instead of leaving the window at the top
  const [fit, setFit] = useState({ down: false, room: null });
  useLayoutEffect(() => {
    if (!open) return undefined;
    const place = () => {
      const r = button.current?.getBoundingClientRect();
      if (!r) return;
      const above = r.top - 12;
      const below = window.innerHeight - r.bottom - 12;
      const down = above < 240 && below > above;
      setFit({ down, room: Math.max(160, Math.floor(down ? below : above)) });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open]);
  const close = useCallback((back = true) => {
    setOpen(false);
    setQuery('');
    // A later frame can steal focus from someone already typing in the message box.
    if (back) button.current?.focus();
  }, []);
  const show = () => {
    if (disabled) return;
    setViewing(value.tool);
    setOpen(true);
    onOpen?.();
  };
  useEffect(() => {
    if (!open) return undefined;
    const away = (event) => !wrap.current?.contains(event.target) && close(false);
    window.addEventListener('mousedown', away);
    return () => window.removeEventListener('mousedown', away);
  }, [open, close]);
  useLayoutEffect(() => {
    if (open) search.current?.focus();
  }, [open]);
  // the keys land on the chosen model when the panel opens, and on the first row of a search
  useEffect(() => {
    const where = rows.findIndex((r) => r.tool.id === value.tool && r.model.value === (chosen?.value || value.model));
    setAt(where >= 0 ? where : 0);
  }, [rows, value.tool, value.model, chosen]);
  useEffect(() => {
    list.current?.querySelector('.is-at')?.scrollIntoView({ block: 'nearest' });
  }, [at]);

  const pick = (row) => {
    const same = row.tool.id === value.tool && row.model.value === value.model;
    // a level the new model does not take is not kept; the tool's own level otherwise
    const effort = row.tool.id === value.tool && row.model.efforts?.includes(value.effort) ? value.effort : null;
    const fast = row.tool.id === value.tool && row.model.fast ? value.fast : false;
    if (!same || !row.own) onChoose({ tool: row.tool.id, model: row.model.value, effort, fast });
    close();
  };
  const toolAt = (step) => {
    if (!tools.length) return;
    const n = tools.findIndex((t) => t.id === shown?.id);
    const next = tools[(n + step + tools.length) % tools.length];
    setViewing(next.id);
    setQuery('');
  };
  const keys = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      return close();
    }
    const inSearch = event.target === search.current;
    const onTab = event.target.getAttribute?.('role') === 'tab';
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!inSearch && !onTab) return;
      event.preventDefault();
      if (onTab) return toolAt(event.key === 'ArrowDown' ? 1 : -1);
      if (rows.length) setAt((n) => (n + (event.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length);
      return undefined;
    }
    if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && ((inSearch && !query) || onTab)) {
      event.preventDefault();
      return toolAt(event.key === 'ArrowRight' ? 1 : -1);
    }
    if (event.key === 'Enter' && inSearch && rows[at]) {
      event.preventDefault();
      return pick(rows[at]);
    }
    return undefined;
  };

  // the slider and the switch belong to the model in use (chosen in this tool)
  const levels = chosen?.efforts?.length ? [null, ...chosen.efforts] : [];
  const level = levels.includes(value.effort) ? value.effort : null;
  const fastHere = Boolean(tool?.fast?.available && chosen?.fast);
  const listId = `${id}-list`;
  const rowId = (n) => `${id}-row-${n}`;
  const chosenIn = (t) => t.id === value.tool;

  return (
    <span className="menu-wrap chat-model-wrap" ref={wrap} onKeyDown={open ? keys : undefined}>
      <button
        ref={button}
        type="button"
        className={`chat-model ${words.chosen ? '' : 'is-plain'}`}
        aria-label="Model"
        aria-haspopup="dialog"
        aria-expanded={open}
        data-tool={tool?.id || ''}
        data-model={value.model || tool?.current || ''}
        data-effort={level || ''}
        data-fast={value.fast && fastHere ? 'on' : 'off'}
        title={chosen?.about || (tool ? `The model ${tool.name} answers with` : 'Model')}
        disabled={disabled}
        onClick={() => (open ? close() : show())}
      >
        <ToolIcon tool={tool?.id} name="" size={13} />
        <span className="chat-model-name">{words.name}</span>
        {words.level && <span className="chat-model-effort">{words.level}</span>}
        {value.fast && fastHere && <Icon name="zap" size={11} className="chat-model-fast" />}
        <Icon name="chevron-down" size={12} />
      </button>
      {open && (
        <div
          className={`menu is-up is-end model-panel ${fit.down ? 'is-down' : ''}`}
          role="dialog"
          aria-label="Model"
          style={fit.room ? { '--room': `${fit.room}px` } : undefined}
        >
          <div className="model-search-row">
            <Icon name="search" size={14} />
            <input
              ref={search}
              className="model-search"
              type="text"
              role="combobox"
              aria-label="Search all models and tools"
              aria-controls={listId}
              aria-expanded="true"
              aria-autocomplete="list"
              aria-activedescendant={rows[at] ? rowId(at) : undefined}
              placeholder="Search all models and tools…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          <div className="model-body">
            <div className="model-rail" role="tablist" aria-orientation="vertical" aria-label="Coding tools">
              {tools.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  className={`model-rail-tool ${t.id === shown?.id && !query ? 'is-on' : ''} ${chosenIn(t) ? 'is-chosen' : ''}`}
                  aria-selected={t.id === shown?.id && !query}
                  aria-label={t.name}
                  title={t.name}
                  tabIndex={t.id === shown?.id ? 0 : -1}
                  data-tool={t.id}
                  onClick={() => {
                    setViewing(t.id);
                    setQuery('');
                    search.current?.focus();
                  }}
                >
                  <ToolIcon tool={t.id} name="" size={18} />
                </button>
              ))}
            </div>
            <div
              className="model-list"
              id={listId}
              role="listbox"
              aria-label={query ? 'Models found' : `Models of ${shown?.name || 'the tool'}`}
              ref={list}
            >
              {rows.map((row, n) => {
                const ticked = row.tool.id === value.tool && row.model.value === (chosen?.value || value.model);
                return (
                  <div
                    key={`${row.tool.id}:${row.model.value}`}
                    id={rowId(n)}
                    role="option"
                    aria-selected={ticked}
                    className={`model-row ${n === at ? 'is-at' : ''} ${row.own ? 'is-own' : ''}`}
                    data-tool={row.tool.id}
                    data-model={row.model.value}
                    title={row.model.about || row.model.value}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseMove={() => n !== at && setAt(n)}
                    onClick={() => pick(row)}
                  >
                    {query && <ToolIcon tool={row.tool.id} name="" size={13} className="model-row-mark" />}
                    <span className="model-row-words">
                      <span className="model-row-name">{row.model.name}</span>
                      {row.own ? (
                        <small>chosen in the tool</small>
                      ) : (
                        (row.model.about || query) && <small>{row.model.about || row.tool.name}</small>
                      )}
                    </span>
                    {ticked && <Icon name="check" size={13} className="model-row-tick" />}
                  </div>
                );
              })}
              {!rows.length && shown?.loading && !query && (
                <div className="model-none" role="status">
                  <Icon name="loader-circle" size={14} className="spin" /> Asking {shown.name} which models it offers…
                </div>
              )}
              {!rows.length && query && (
                <div className="model-none" role="status">
                  No model called “{query.trim()}” in your tools.
                </div>
              )}
              {!rows.length && !query && shown && !shown.loading && (
                <div className="model-none" role="status">
                  {shown.line || `${shown.name} did not say which models it offers.`}
                </div>
              )}
              {rows.length > 0 && !query && shown?.line && (shown.source === 'none' || shown.stale) && (
                <div className="model-line">{shown.line}</div>
              )}
            </div>
          </div>
          {!query && shown?.id === value.tool && chosen && (levels.length > 0 || fastHere) && (
            <div className="model-foot">
              {levels.length > 0 && (
                <>
                  <span className="model-level-word" id={`${id}-level`}>
                    {levelWords(level)}
                  </span>
                  <span className="model-slider" style={{ '--stops': levels.length }}>
                    <input
                      type="range"
                      className="model-range"
                      min={0}
                      max={levels.length - 1}
                      step={1}
                      value={levels.indexOf(level)}
                      aria-label="How hard it thinks"
                      aria-valuetext={levelWords(level)}
                      aria-describedby={`${id}-level`}
                      onChange={(event) => onChoose({ ...value, effort: levels[Number(event.target.value)] || null })}
                    />
                    <span className="model-dots" aria-hidden="true">
                      {levels.map((l, n) => (
                        <i key={l || 'auto'} className={n === levels.indexOf(level) ? 'is-on' : ''} />
                      ))}
                    </span>
                  </span>
                </>
              )}
              <span className="grow" />
              {fastHere && (
                <button
                  type="button"
                  role="switch"
                  className={`model-fast ${value.fast ? 'is-on' : ''}`}
                  aria-checked={value.fast}
                  title={
                    value.fast
                      ? 'Fast is on: answers sooner, at the tool\u2019s fast rate'
                      : 'Fast: answers sooner, at the tool\u2019s fast rate'
                  }
                  onClick={() => onChoose({ ...value, fast: !value.fast })}
                >
                  <Icon name="zap" size={13} /> Fast
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </span>
  );
}
