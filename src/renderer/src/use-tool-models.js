/**
 * use-tool-models.js — the models of every coding tool installed on this computer, for the model picker: each
 * tool's list is asked of the tool itself (main/tool-models-ipc.js) the first time the panel opens, never before
 * (a tool is not started behind the person's back). A tool driven directly (Claude Code as a chat of the app)
 * already told its list as it started: that list is used as it is.
 */
import { useCallback, useRef, useState } from 'react';
import { call } from './desktop.js';

/**
 * @param {{ id: string, name: string }[]} installed the tools found on this computer
 * @param {{ id: string, models?: object[], fast?: object }|null} live what the conversation's tool said itself
 * @returns {{ tools: object[], ask: () => void, known: (id: string) => void }} `ask`: the panel opened, every list
 *   is wanted; `known`: the list a tool answered earlier, if any, so a kept choice is named without starting the tool
 */
export function useToolModels(installed, live) {
  const [lists, setLists] = useState({});
  const asked = useRef(new Set());
  const known = useCallback((id) => {
    if (asked.current.has(id)) return;
    call('tool:models', { tool: id, kept: true })
      .then((got) => {
        if (got?.models?.length) setLists((l) => (l[id]?.models?.length ? l : { ...l, [id]: got }));
      })
      .catch(() => {});
  }, []);
  const askOne = useCallback((id) => {
    if (asked.current.has(id)) return;
    asked.current.add(id);
    setLists((l) => ({ ...l, [id]: { loading: true } }));
    call('tool:models', { tool: id })
      .then((got) => setLists((l) => ({ ...l, [id]: got })))
      .catch((err) => setLists((l) => ({ ...l, [id]: { models: [], source: 'none', current: null, line: err.message } })));
  }, []);
  const liveId = live?.models?.length ? live.id : null;
  const ask = useCallback(() => {
    for (const t of installed) if (t.id !== liveId) askOne(t.id);
  }, [installed, liveId, askOne]);
  const tools = installed.map((t) =>
    t.id === liveId
      ? {
          id: t.id,
          name: t.name,
          models: live.models,
          source: 'tool',
          current: null,
          fast: live.fast || { available: false, reason: null },
          line: null,
        }
      : {
          id: t.id,
          name: t.name,
          models: [],
          source: 'none',
          current: null,
          fast: { available: false, reason: null },
          line: null,
          ...(lists[t.id] || {}),
        },
  );
  return { tools, ask, known };
}
