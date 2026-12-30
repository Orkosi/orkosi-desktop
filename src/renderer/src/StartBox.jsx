/**
 * StartBox.jsx — the message box of a folder whose conversation has not begun: the same box as a conversation's
 * (Composer.jsx), where the model button chooses the tool to start with and its model, and sending starts that tool
 * on the words written. The choice is kept per folder and is what the next conversation here starts with.
 */
import { useEffect, useRef, useState } from 'react';
import Composer from './Composer.jsx';
import { call } from './desktop.js';
import { useToolModels } from './use-tool-models.js';
import { modelOf } from './model-choice.js';

/**
 * @param {{ idea?: { words: string } | null, setIdea?: (value: null) => void, workspaceId: string, tools: { id: string, name: string, direct?: boolean }[], agent: string,
 *   onAgent: (id: string) => void, onStart: (what: { agent: string, model: string|null, effort: string|null, fast: boolean, mode: string|null, message: string|null }) => Promise<void>,
 *   under: object|null, toast: (words: string, tone?: string) => void, isTask?: boolean }} props
 */
export default function StartBox({ workspaceId, idea, setIdea, tools, agent, onAgent, onStart, under, toast, isTask = false }) {
  const [draft, setDraft] = useState(idea?.words || '');
  useEffect(() => {
    if (idea) setIdea(null);
  }, [idea, setIdea]);
  const [choice, setChoice] = useState({ model: null, effort: null, fast: false });
  const [mode, setMode] = useState('ask');
  const [busy, setBusy] = useState(false);
  const input = useRef(null);
  const tool = tools.find((t) => t.id === agent) || tools[0] || null;
  const { tools: listed, ask, known } = useToolModels(tools, null);
  // the folder's last choice, when that tool is still here; named by the list that tool gave earlier
  useEffect(() => {
    let alive = true;
    call('tool:choice', { workspaceId })
      .then((kept) => {
        if (!alive || !kept?.agent || !tools.some((t) => t.id === kept.agent)) return;
        onAgent(kept.agent);
        setChoice({ model: kept.model, effort: kept.effort, fast: kept.fast });
        if (kept.model) known(kept.agent);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per folder
  }, [workspaceId]);
  useEffect(() => {
    input.current?.focus();
  }, []);
  const choose = (next) => {
    if (next.tool !== tool?.id) onAgent(next.tool);
    setChoice({ model: next.model, effort: next.effort, fast: next.fast });
    call('tool:choose', { workspaceId, agent: next.tool, model: next.model, effort: next.effort, fast: next.fast }).catch(() => {});
  };
  const send = async () => {
    const text = draft.trim();
    if (!tool || busy || (!text && !isTask)) return;
    setBusy(true);
    try {
      await onStart({ agent: tool.id, ...choice, mode: tool.direct ? mode : null, message: text || null });
      setDraft('');
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  };
  const picked = modelOf(
    listed.find((t) => t.id === tool?.id),
    choice.model,
  );
  return (
    <div className="start-box">
      <Composer
        draft={draft}
        setDraft={setDraft}
        inputRef={input}
        placeholder={
          tool
            ? isTask
              ? `Ask ${tool.name} anything about this task, or start it on the brief`
              : 'Ask anything'
            : 'Install a coding tool first'
        }
        open={Boolean(tool) && !busy}
        working={false}
        label={tool ? `Message ${tool.name}` : 'Message'}
        onSend={send}
        // (no plus and the short placeholder: "@" files and "/" commands are looked up only once a conversation runs)
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.key !== 'Enter' || event.shiftKey) return;
          event.preventDefault();
          send();
        }}
        toast={toast}
        mode={
          tool
            ? tool.direct
              ? { kind: 'menu', mode, toolName: tool.name, onChoose: setMode }
              : { kind: 'tool', toolName: tool.name, onTerminal: null }
            : null
        }
        picker={
          tool
            ? {
                tools: [listed.find((t) => t.id === tool.id), ...listed.filter((t) => t.id !== tool.id)].filter(Boolean),
                value: { tool: tool.id, model: picked ? picked.value : choice.model, effort: choice.effort, fast: choice.fast },
                onChoose: choose,
                onOpen: ask,
              }
            : null
        }
        under={under}
      />
    </div>
  );
}
