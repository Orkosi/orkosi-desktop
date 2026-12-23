/**
 * StopAsk.jsx — "Build it on this computer", pressed on a task Orkosi's own builder already has (a new task is
 * started the moment it exists). The person is asked once; a yes pauses the task as its own page does, and the app
 * takes it as soon as the builder let go (Build.jsx stopAndBuild).
 */
import { Icon } from './icons.jsx';
import { Dialog } from './Dialogs.jsx';

/** @param {{ task: any, toolName?: string, onCancel: () => void, onYes: () => void }} props */
export default function StopAsk({ task, toolName, onCancel, onYes }) {
  const tool = toolName || 'your coding tool';
  const submit = (event) => {
    event.preventDefault();
    onYes();
  };
  return (
    <Dialog label="Build this task here instead" onClose={onCancel} onSubmit={submit}>
      <h2>Orkosi has started on this task</h2>
      <p className="muted" data-stop-ask={task.id}>
        {task.title ? <strong>{task.title}</strong> : `Task ${task.id}`} is being built by Orkosi now. Stop that and build it on this
        computer with {tool} instead?
      </p>
      <p className="muted">
        Orkosi lets go of it when its running step ends: within a minute at best, usually about a quarter of an hour, at times a little
        longer. The task then opens here by itself, and you can go on working meanwhile. What Orkosi did until then is charged as usual; the
        build you do here is not.
      </p>
      <div className="row end">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Let Orkosi build it
        </button>
        <button type="submit" className="btn btn-primary" autoFocus>
          <Icon name="monitor" /> Stop it and build here
        </button>
      </div>
    </Dialog>
  );
}
