/**
 * NewTask.jsx — a new task of an Orkosi product, written here. It is created through the same public door the
 * person's key opens (POST /tasks), and Orkosi builds it as any task. It is not offered "to build here": the server
 * hands a new task to its own builder the moment it exists, so a take right after would lose that race and the
 * person would be charged for a build they meant to do themselves. That waits for a create that reserves the task
 * for its owner (the monorepo's open entry own-build-new-task-claimed-before-its-owner-can-take-it).
 */
import { useState } from 'react';
import { Icon } from './icons.jsx';
import { call } from './desktop.js';
import { Dialog } from './Dialogs.jsx';

/**
 * @param {{ products: any[], product: string, onClose: () => void, onMade: (task: any) => void,
 *   toast: (words: string, tone?: string) => void }} props
 */
export default function NewTask({ products, product, onClose, onMade, toast }) {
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
      const task = await call('orkosi:new-task', { product: of, title, description });
      toast(`Task #${task.id} was created. Orkosi builds it.`, 'ok');
      onMade({ ...task, product_slug: task.product_slug || of });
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
        <span>What should be done</span>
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
        <span>The details (optional)</span>
        <textarea
          className="input"
          rows={5}
          placeholder="What it should look like, where it goes, what must not change"
          aria-label="Details of the task"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>
      <p className="muted">
        Orkosi starts on a new task as soon as it exists, as on any task of the product (charged to the workspace as usual). To build a task
        on this computer instead, take one that waits from the list: one in the backlog, or one that was sent back.
      </p>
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
          <Icon name={busy ? 'loader-circle' : 'plus'} className={busy ? 'spin' : ''} /> {busy ? 'Creating' : 'Create the task'}
        </button>
      </div>
    </Dialog>
  );
}
