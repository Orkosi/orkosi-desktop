/**
 * Welcome.jsx — the first screen of a signed-in person on this computer, and the Build place whenever no folder is
 * in front: the steps before a task is built here (the account, this computer's key, the person's own coding tool,
 * a product, a first task), each checked against the computer as it is now, and under them the tasks that can be
 * built here right away. The coding tool is the person's own, signed in as they left it: this screen only looks
 * whether it is installed, and says how to install one.
 */
import { useState } from 'react';
import { Icon, Mark } from './icons.jsx';
import { ToolIcon } from './ToolIcon.jsx';
import { call } from './desktop.js';
import { STATUS_WORDS, TAKEABLE } from './task-words.js';
import { showPage } from './bus.js';

/** One step: its mark (done, the one to do now, or later), its words, and what is under it while it is the one to do. */
function Step({ n, step, now, title, detail, children, action }) {
  const looking = now && !step.done && step.known === false; // not known yet: nothing is said to be missing
  const open = now && !step.done && !looking;
  return (
    <li className={`start-step ${step.done ? 'is-done' : open ? 'is-now' : 'is-later'}`} data-step={step.id} data-done={step.done}>
      <span className="start-mark" aria-hidden="true">
        {step.done ? <Icon name="check" size={12} /> : looking ? <Icon name="loader-circle" size={12} className="spin" /> : n}
      </span>
      <div className="start-words">
        <h3>
          {title}
          <span className="sr">{step.done ? ': done' : open ? ': the next step' : ': later'}</span>
        </h3>
        {detail && <p className="muted">{detail}</p>}
        {open && children}
      </div>
      {step.done && action}
    </li>
  );
}

/** A coding tool that is not on this computer: the line that installs it, to copy, and where its own guide is. */
function Install({ tool, toast }) {
  return (
    <li className="start-install">
      <ToolIcon tool={tool.id} name="" size={18} />
      <span className="start-install-words">
        <strong>{tool.name}</strong>
        {tool.install ? <code className="mono">{tool.install}</code> : <span className="muted">Not available for this system</span>}
      </span>
      {tool.install && (
        <button
          type="button"
          className="btn btn-sm"
          aria-label={`Copy the line that installs ${tool.name}`}
          onClick={() =>
            navigator.clipboard.writeText(tool.install).then(
              () => toast('Copied. Paste it in a terminal.', 'ok'),
              () => toast('It could not be copied.'),
            )
          }
        >
          <Icon name="copy" /> Copy
        </button>
      )}
      {tool.docs && (
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => call('open:external', tool.docs).catch(() => {})}>
          Guide
        </button>
      )}
    </li>
  );
}

/**
 * @param {{
 *   me: object|null, onState: (s: object) => void, toast: Function, steps: Array<object>,
 *   tools: object|null, agents: Array<object>, agent: string, product: object|null, loadError: string,
 *   tasks: Array<object>|null, hereOf: (taskId: any) => object|null, opening: any,
 *   onBuild: (task: object) => void, onOpen: (workspaceId: string) => void, onFolder: () => void,
 *   onNewTask: () => void, onLook: () => Promise<any>,
 * }} props
 */
export default function Welcome({
  me,
  onState,
  toast,
  steps,
  tools,
  agents,
  agent,
  product,
  loadError,
  tasks,
  hereOf,
  opening,
  onBuild,
  onOpen,
  onFolder,
  onNewTask,
  onLook,
}) {
  const [busy, setBusy] = useState('');
  const [refused, setRefused] = useState('');
  const by = Object.fromEntries(steps.map((s) => [s.id, s]));
  const done = steps.filter((s) => s.done).length;
  const next = steps.find((s) => !s.done)?.id || null;
  const ready = steps.slice(0, 4).every((s) => s.done);
  const tool = agents.find((a) => a.id === agent) || agents[0] || null;
  const first = String(me?.display_name || me?.name || '')
    .trim()
    .split(/\s+/)[0];

  const connect = () => {
    setBusy('connect');
    setRefused('');
    call('connect:start')
      .then(onState)
      .catch((err) => setRefused(err.message))
      .finally(() => setBusy(''));
  };
  const look = () => {
    setBusy('look');
    Promise.resolve(onLook()).finally(() => setBusy(''));
  };

  const takeable = (tasks || []).filter((t) => TAKEABLE.has(t.status) && !hereOf(t.id));
  const mine = (tasks || []).filter((t) => hereOf(t.id));
  const missing = (tools?.agents || []).filter((a) => !a.installed && !a.more);

  return (
    <div className="start" data-screen="welcome">
      <div className="start-drag drag" />
      <div className="start-box">
        <header className="start-head">
          <Mark size={36} />
          <div>
            <h1>{next ? `Welcome${first ? `, ${first}` : ''}` : 'Build on this computer'}</h1>
            <p className="muted">
              {next
                ? 'A few steps, and the coding tool you already use builds the tasks of your products on this computer.'
                : `Pick a task: it gets a folder of its own here and ${tool?.name || 'your coding tool'} starts on it.`}
            </p>
          </div>
          {next && (
            <div className="start-progress">
              <span>
                {done} of {steps.length}
              </span>
              <progress value={done} max={steps.length} aria-label={`Getting started: ${done} of ${steps.length} done`} />
            </div>
          )}
        </header>

        {next && (
          <ol className="start-steps" aria-label="Getting started">
            <Step n={1} step={by.account} now={next === 'account'} title="Signed in to Orkosi" detail={me?.email || null} />
            <Step
              n={2}
              step={by.computer}
              now={next === 'computer'}
              title={by.computer.done ? 'This computer is connected' : 'Connect this computer'}
              detail={
                by.computer.done
                  ? 'It has a key of its own, kept on this computer. App settings ends it.'
                  : 'One press gives this computer a key of its own, so it can take tasks and hand the work back.'
              }
            >
              {refused && (
                <p className="start-refused" role="alert">
                  {refused}
                </p>
              )}
              <div className="row">
                <button type="button" className="btn btn-primary" onClick={connect} disabled={busy === 'connect'}>
                  <Icon name={busy === 'connect' ? 'loader-circle' : 'plug'} className={busy === 'connect' ? 'spin' : ''} /> Connect this
                  computer
                </button>
              </div>
            </Step>
            <Step
              n={3}
              step={by.tool}
              now={next === 'tool'}
              title={by.tool.done ? `${agents.map((a) => a.name).join(' and ')} on this computer` : 'Your coding tool'}
              detail={
                by.tool.done
                  ? `${tool?.name} starts first. It is your own tool with your own sign-in: Orkosi never sees it.`
                  : !by.tool.known
                    ? 'Looking for the coding tools of this computer…'
                    : 'Orkosi brings no coding tool: it starts the one you already use, in the folder of the task, signed in as you left it.'
              }
              action={
                agents.length > 1 ? (
                  <button type="button" className="link" onClick={() => call('app:set-tab', 'settings').catch(() => {})}>
                    Change
                  </button>
                ) : null
              }
            >
              {by.tool.known && (
                <>
                  <ul className="start-installs" aria-label="Coding tools to install">
                    {agents.length === 0 && missing.slice(0, 2).map((a) => <Install key={a.id} tool={a} toast={toast} />)}
                    {tools && !tools.git && (
                      <li className="start-install">
                        <Icon name="git-branch" />
                        <span className="start-install-words">
                          <strong>git</strong>
                          <span className="muted">Not installed. The code of a product is downloaded with it.</span>
                        </span>
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          onClick={() => call('open:external', 'https://git-scm.com/downloads').catch(() => {})}
                        >
                          Guide
                        </button>
                      </li>
                    )}
                  </ul>
                  {agents.length === 0 && missing.length > 2 && (
                    <p className="muted start-others">
                      Also started from here once it is on this computer:{' '}
                      {missing
                        .slice(2)
                        .map((a) => a.name)
                        .join(', ')}
                      .
                    </p>
                  )}
                  <div className="row">
                    <button type="button" className="btn btn-primary" onClick={look} disabled={busy === 'look'}>
                      <Icon name={busy === 'look' ? 'loader-circle' : 'refresh-cw'} className={busy === 'look' ? 'spin' : ''} /> Look again
                    </button>
                    <span className="muted">Install one in a terminal, sign in to it there once, then look again.</span>
                  </div>
                </>
              )}
            </Step>
            <Step
              n={4}
              step={by.product}
              now={next === 'product'}
              title={by.product.done ? `${product?.name || product?.slug || 'Your product'} is in front` : 'A product to work on'}
              detail={
                by.product.done
                  ? 'The name at the top of the left bar switches to another.'
                  : loadError || 'A product is a website or an app Orkosi builds, hosts and markets. Its tasks are listed at the left.'
              }
            >
              <div className="row">
                <button type="button" className="btn btn-primary" onClick={() => showPage('products')}>
                  <Icon name="plus" /> Start your first product
                </button>
              </div>
            </Step>
            <Step
              n={5}
              step={by.task}
              now={next === 'task'}
              title="Build a task here"
              detail={
                next === 'task'
                  ? `Take one below, or write a new one: ${tool?.name || 'your coding tool'} starts on it with the brief of the task.`
                  : null
              }
            />
          </ol>
        )}

        {ready && (
          <section className="start-ready" aria-label="Ready to build here">
            <h2>Ready to build here</h2>
            {tasks === null ? (
              <p className="muted">Loading the tasks…</p>
            ) : takeable.length === 0 && mine.length === 0 ? (
              <div className="start-none">
                <p className="muted">
                  No task of {product?.name || 'this product'} waits to be built right now. Write one, and it opens here with your coding
                  tool at work on it.
                </p>
                <button type="button" className="btn btn-primary" onClick={() => onNewTask(true)}>
                  <Icon name="hammer" /> Write a task and build it here
                </button>
              </div>
            ) : (
              <ul className="start-tasks">
                {mine.slice(0, 3).map((t) => (
                  <li key={t.id}>
                    <span className="start-task-words">
                      <strong>{t.title || `Task ${t.id}`}</strong>
                      <span className="muted">#{t.id} · On this computer</span>
                    </span>
                    <button type="button" className="btn btn-sm" onClick={() => onOpen(hereOf(t.id).id)}>
                      Open
                    </button>
                  </li>
                ))}
                {takeable.slice(0, 5).map((t) => (
                  <li key={t.id}>
                    <span className="start-task-words">
                      <strong>{t.title || `Task ${t.id}`}</strong>
                      <span className="muted">
                        #{t.id} · {STATUS_WORDS[t.status] || t.status}
                      </span>
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      aria-label={`Build here: ${t.title || `task ${t.id}`}`}
                      onClick={() => onBuild(t)}
                      disabled={opening !== null}
                    >
                      {opening === t.id ? <Icon name="loader-circle" className="spin" /> : <Icon name="hammer" />} Build here
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="muted start-note">
              A task you take waits for you: Orkosi does not build it, and the build is not charged. When you hand it back, Orkosi runs its
              checks, reviews the work and ships it.
            </p>
          </section>
        )}

        <footer className="start-foot">
          {ready && (
            <button type="button" className="btn" onClick={onNewTask}>
              <Icon name="plus" /> New task
            </button>
          )}
          <button type="button" className="btn" onClick={onFolder}>
            <Icon name="pencil" /> New chat in a folder
          </button>
          <button type="button" className="link" onClick={() => showPage('dashboard')}>
            Go to the dashboard
          </button>
        </footer>
      </div>
    </div>
  );
}
