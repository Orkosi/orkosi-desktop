/**
 * NewTask.jsx — a new task of an Orkosi product, written here. It is created through the same public door the
 * person's key opens (POST /tasks). Who builds it is the person's choice: Orkosi (as any task), or the coding tool
 * on this computer. The server hands a new task to its own builder the moment it exists and has no way yet to
 * create one reserved for its owner (the monorepo's open entry
 * own-build-new-task-claimed-before-its-owner-can-take-it), so "on this computer" is two steps the app does in a
 * row: the task is created, then Orkosi's start on it is stopped and it is taken (Build.jsx stopAndBuild). The
 * words under the choice say so, and that a start Orkosi already made is charged.
 */
import { useState } from 'react';
import { Icon } from './icons.jsx';
import { call } from './desktop.js';
import { Dialog } from './Dialogs.jsx';
import { MicButton } from './Dictation.jsx';

/**
 * @param {{ products: any[], product: string, here?: boolean, canBuildHere?: boolean, toolName?: string,
 *   onClose: () => void, onMade: (task: any, how?: { here: boolean }) => void,
 *   toast: (words: string, tone?: string) => void }} props
 * `here`: opened to write a task for this computer. `canBuildHere`: the computer is connected and has a coding tool.
 */
export default function NewTask({ products, product, here = false, canBuildHere = false, toolName, onClose, onMade, toast }) {
  const [who, setWho] = useState(here && canBuildHere ? 'here' : 'orkosi');
  const [of, setOf] = useState(product || products[0]?.slug || '');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    if (!title.trim() || !of || busy) return;
    setBusy(true);
    setRefused('');
    try {
      const mine = who === 'here' && canBuildHere;
      const task = await call('orkosi:new-task', { product: of, title, description, here: mine });
      toast(mine ? `Task #${task.id} was created. It opens on this computer.` : `Task #${task.id} was created. Orkosi builds it.`, 'ok');
      onMade({ ...task, title: task.title || title.trim(), product_slug: task.product_slug || of }, { here: mine });
    } catch (err) {
      // the door's own words: a very similar task exists, the workspace has no credits, the product has no repository
      setRefused(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog label="New task" onClose={onClose} onSubmit={submit}>
      <h2>New task</h2>
      <label className="field">
        <span>Product</span>
        <select className="input select" value={of} onChange={(e) => setOf(e.target.value)} aria-label="Product of the task">
          {products.map((p) => (
            <option key={p.slug} value={p.slug}>
              {p.name || p.slug}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span className="field-label">
          What should be done
          <MicButton value={title} onChange={setTitle} toast={toast} what="the title" size={12} />
        </span>
        <input
          className="input"
          autoFocus
          maxLength={500}
          placeholder="Add the opening hours to the home page"
          aria-label="Title of the task"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label className="field">
        <span className="field-label">
          The details (optional)
          <MicButton value={description} onChange={setDescription} toast={toast} what="the details" size={12} />
        </span>
        <textarea
          className="input"
          rows={5}
          placeholder="What it should look like, where it goes, what must not change"
          aria-label="Details of the task"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>
      <fieldset className="field who-builds">
        <legend>Who builds it</legend>
        <label className="who-builds-row">
          <input type="radio" name="who-builds" value="orkosi" checked={who === 'orkosi'} onChange={() => setWho('orkosi')} />
          <span>
            <strong>Orkosi</strong>
            <span className="muted">It starts as soon as the task exists, charged to the workspace as usual.</span>
          </span>
        </label>
        <label className="who-builds-row" data-disabled={!canBuildHere}>
          <input
            type="radio"
            name="who-builds"
            value="here"
            checked={who === 'here'}
            disabled={!canBuildHere}
            onChange={() => setWho('here')}
          />
          <span>
            <strong>{toolName || 'My coding tool'}, on this computer</strong>
            <span className="muted">
              {canBuildHere
                ? 'The task opens here and your tool starts on it. The build is not charged; Orkosi checks, reviews and ships what you hand back. Orkosi’s own builder picks a new task up at once: the app stops it, and the task opens here when the builder lets go, usually within a quarter of an hour, at times a little longer.'
                : 'Connect this computer and install a coding tool first.'}
            </span>
          </span>
        </label>
      </fieldset>
      {refused && (
        <p className="warn" role="alert">
          {refused}
        </p>
      )}
      <div className="row end">
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy || !title.trim() || !of}>
          <Icon name={busy ? 'loader-circle' : 'plus'} className={busy ? 'spin' : ''} />{' '}
          {busy ? 'Creating' : who === 'here' && canBuildHere ? 'Create and build here' : 'Create the task'}
        </button>
      </div>
    </Dialog>
  );
}
