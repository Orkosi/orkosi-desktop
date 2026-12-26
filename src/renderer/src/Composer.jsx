/**
 * Composer.jsx — the one message box, the same whichever coding tool is behind it: the words on top; under them a
 * plus that names a file and a shield for how much the tool asks; at the right the model with how hard it thinks
 * (ModelPicker.jsx), a ring for how full the conversation is, the microphone, and the stop button while the tool
 * works, else the arrow. Over the box a pill counts what runs right now (sub-agents, commands) and opens to them;
 * under it stand the computer, the folder and the branch, each a control where the app has the action. A quiet
 * line under the box says what the last choice did. ChatView.jsx draws it for a conversation; Workspace.jsx for a
 * folder whose conversation has not begun, where sending starts the chosen tool.
 */
import { Icon } from './icons.jsx';
import { ModeMenu } from './ChatControls.jsx';
import ModelPicker from './ModelPicker.jsx';
import { ContextRing } from './ChatMeter.jsx';
import { MicButton } from './Dictation.jsx';
import './composer.css';

/**
 * The shield of a tool that keeps its terminal: how much it asks is chosen in that terminal, one press away.
 * @param {{ toolName: string, onTerminal?: (() => void)|null }} props
 */
function ToolShield({ toolName, onTerminal }) {
  const words = `How much ${toolName} asks before it acts is chosen in its own terminal`;
  return (
    <button
      type="button"
      className="chat-mode is-tool"
      aria-label={words}
      title={`${words}${onTerminal ? ' (opens it)' : ''}`}
      data-mode="tool"
      disabled={!onTerminal}
      onClick={onTerminal || undefined}
    >
      <Icon name="shield" size={14} />
    </button>
  );
}

/**
 * @param {{ draft: string, inputRef: any, placeholder: string, open: boolean, working: boolean, label: string,
 *   onSend: (now?: boolean) => void, onStop?: (() => void)|null, onPlus?: (() => void)|null, onChange: (event: any) => void,
 *   onKeyDown?: (event: any) => void, onBlur?: () => void, onPaste?: (event: any) => void, onDrop?: (event: any) => void,
 *   setDraft: (text: string) => void, toast: (words: string, tone?: string) => void,
 *   mode: null | { kind: 'menu', mode: string, toolName: string, onChoose: (mode: string) => void } | { kind: 'tool', toolName: string, onTerminal?: (() => void)|null },
 *   picker: null | { tools: object[], value: object, onChoose: (next: object) => void, onOpen?: () => void },
 *   usage?: object|null, note?: null | { words: string, action?: { words: string, onPress: () => void } },
 *   under?: null | { machine?: string|null, folder?: string|null, onFolder?: (() => void)|null, branch?: string|null, onBranch?: (() => void)|null, end?: any },
 *   above?: any, children?: any }} props
 *   `children`: what stands between the queue and the box (a list of files for "@", the "/" list).
 */
export default function Composer({
  draft,
  setDraft,
  inputRef,
  placeholder,
  open,
  working,
  label,
  onSend,
  onStop = null,
  onPlus = null,
  onChange,
  onKeyDown,
  onBlur,
  onPaste,
  onDrop,
  toast,
  mode = null,
  picker = null,
  usage = null,
  note = null,
  under = null,
  above = null,
  children = null,
}) {
  return (
    <>
      {above}
      {children}
      <form
        className="chat-form is-composer"
        onSubmit={(event) => {
          event.preventDefault();
          onSend();
        }}
      >
        <textarea
          ref={inputRef}
          className="chat-input"
          rows={1}
          placeholder={placeholder}
          aria-label={label}
          value={draft}
          disabled={!open}
          onChange={onChange}
          onBlur={onBlur}
          onPaste={onPaste}
          onDragOver={(event) => event.preventDefault()}
          onDrop={onDrop}
          onKeyDown={onKeyDown}
        />
        <div className="chat-form-row">
          {/* (the plus names a file: only where "@" really looks one up) */}
          {onPlus && (
            <button
              type="button"
              className="chat-plus"
              aria-label="Name a file of this folder"
              title="Name a file of this folder (@). A picture can be pasted, a file dropped."
              disabled={!open}
              onClick={onPlus}
            >
              <Icon name="plus" size={14} />
            </button>
          )}
          {mode?.kind === 'menu' && <ModeMenu mode={mode.mode} toolName={mode.toolName} onChoose={mode.onChoose} />}
          {mode?.kind === 'tool' && <ToolShield toolName={mode.toolName} onTerminal={mode.onTerminal} />}
          <span className="grow" />
          {picker && (
            <ModelPicker tools={picker.tools} value={picker.value} onChoose={picker.onChoose} onOpen={picker.onOpen} disabled={!open} />
          )}
          <ContextRing usage={usage} />
          <MicButton value={draft} onChange={setDraft} toast={toast} disabled={!open} what="the message" />
          {working && onStop && (
            <button type="button" className="chat-round is-stop" aria-label="Stop" title="Stop what it is doing" onClick={onStop}>
              <Icon name="square" size={12} />
            </button>
          )}
          <button
            type="submit"
            className="chat-round"
            aria-label={working ? 'Add to the queue' : 'Send'}
            title={working ? 'Add to the queue (Enter): sent when the tool has finished' : 'Send (Enter)'}
            disabled={!open || !draft.trim()}
          >
            <Icon name={working ? 'list-plus' : 'arrow-up'} />
          </button>
        </div>
      </form>
      {note && (
        <div className="chat-choice-note" role="status" aria-live="polite">
          <span>{note.words}</span>
          {note.action && (
            <button type="button" className="chat-choice-action" onClick={note.action.onPress}>
              {note.action.words}
            </button>
          )}
        </div>
      )}
      {under && (
        <div className="chat-under">
          {under.machine && (
            <span className="chat-chip chat-where" title="The computer the tool runs on">
              <Icon name="laptop" size={12} /> {under.machine}
            </span>
          )}
          {under.folder &&
            (under.onFolder ? (
              <button
                type="button"
                className="chat-chip chat-where is-button"
                title="Show the folder on this computer"
                onClick={under.onFolder}
              >
                <Icon name="folder" size={12} /> {under.folder}
              </button>
            ) : (
              <span className="chat-chip chat-where" title="The folder of this conversation">
                <Icon name="folder" size={12} /> {under.folder}
              </span>
            ))}
          {under.branch &&
            (under.onBranch ? (
              <button
                type="button"
                className="chat-chip chat-where is-button"
                title="The branch of this folder: switch or make one"
                onClick={under.onBranch}
              >
                <Icon name="git-branch" size={12} /> {under.branch}
              </button>
            ) : (
              <span className="chat-chip chat-where" title="The branch of this folder">
                <Icon name="git-branch" size={12} /> {under.branch}
              </span>
            ))}
          <span className="grow" />
          {under.end}
        </div>
      )}
    </>
  );
}
