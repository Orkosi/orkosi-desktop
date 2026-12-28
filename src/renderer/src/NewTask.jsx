/**
 * NewTask.jsx — a new task of an Orkosi product, written here. It is created through the same public door the
 * person's key opens (POST /tasks). Who builds it is the person's choice: Orkosi (as any task), or the coding tool
 * on this computer. Local tasks are reserved in the creation request.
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
      const task = await call('orkosi:new-task', { product: of, title, description, here: mine, tool: toolName });
      toast(mine ? `Task #${task.id} was created. It opens on this computer.` : `Task #${task.id} was created. Orkosi builds it.`, 'ok');
      onMade({ ...task, title: task.title || title.trim(), product_slug: task.product_slug || of }, { here: mine });
    } catch (err) {
      // the door's own words: a very similar task exists, the workspace has no credits, the product has no repository
      setRefused(
        err.code === 'OWN_BUILD_SWITCH_OFF'
          ? `No task was created. Connect GitHub in Settings and turn on “Build with my own coding tool” on this product’s Code page. Then try again here. ${err.message}`
          : err.message,
      );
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
                ? 'The task opens here and your tool starts on it. The build is not charged; Orkosi checks, reviews and ships what you hand back.'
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
