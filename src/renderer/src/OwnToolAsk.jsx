/**
 * OwnToolAsk.jsx — a task was taken on a product whose owner never said "my own coding tool may build this one":
 * Orkosi refuses the take (OWN_BUILD_SWITCH_OFF). Instead of sending the person to look for a switch, the two
 * things it needs are asked here, in order, and the task is taken again: their GitHub name (the repository is
 * shared with it) and their yes for this product.
 * Routes: GET /billing/products (the product's app), GET /customer-apps/:appId/github-access,
 * GET /profile/github, PATCH /profile (a typed name) or POST /profile/github/connect (GitHub's own page, in the
 * browser), PUT /customer-apps/:appId/github-access/own-tool.
 */
import { useCallback, useEffect, useState } from 'react';
import { call } from './desktop.js';
import { Icon } from './icons.jsx';
import { Dialog } from './Dialogs.jsx';
import { api, itemOf, seg } from './orkosi/api.js';
import { ownToolStep } from './own-tool-step.js';

export default function OwnToolAsk({ productSlug, productName, toolName, origin, onReady, onCancel }) {
  const [found, setFound] = useState(null); // { appId, access, github } once read
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [words, setWords] = useState('');
  const [opened, setOpened] = useState(false); // GitHub's page is open in the browser: looked again until the name is there
  const product = productName || 'this product';
  const tool = toolName || 'Your coding tool';

  const read = useCallback(async () => {
    const lines = itemOf(await api.get('/billing/products'))?.lines || [];
    const appId = lines.find((l) => l.slug === productSlug)?.customer_app_id ?? null;
    if (!appId) return setFound({ appId: null, access: null, github: null });
    const [access, github] = await Promise.all([
      api.get(`/customer-apps/${seg(appId)}/github-access`).then(itemOf),
      api
        .get('/profile/github')
        .then(itemOf)
        .catch(() => null),
    ]);
    setFound({ appId, access, github });
  }, [productSlug]);
  useEffect(() => {
    read().catch((err) => (setWords(err.message), setFound({ appId: null, access: null, github: null })));
  }, [read]);

  const step = found ? ownToolStep(found.access, found.github) : null;
  // (already on, by this person in another window: nothing to ask, the task is taken again)
  useEffect(() => {
    if (step === 'ready') onReady();
  }, [step, onReady]);

  const act = async (fn) => {
    setBusy(true);
    setWords('');
    try {
      await fn();
    } catch (err) {
      setWords(err.message);
    } finally {
      setBusy(false);
    }
  };
  const send = (event) => {
    event.preventDefault();
    if (busy) return;
    if (step === 'name')
      return act(async () => {
        await api.patch('/profile', { github_username: name.trim() });
        await read();
      });
    if (step === 'switch')
      return act(async () => {
        // (the repository is shared and prepared before the answer: waited on as a slow route)
        await api.put(`/customer-apps/${seg(found.appId)}/github-access/own-tool`, { on: true }, undefined, { slow: true });
        onReady();
      });
  };
  const connect = () =>
    act(async () => {
      const out = itemOf(await api.post('/profile/github/connect', {}));
      // (the answer is a door on Orkosi's own address, good once and for two minutes: nothing else is opened)
      if (!String(out?.url || '').startsWith('/api/auth/oauth/initiate?')) throw new Error('Orkosi gave no page to open. Try again.');
      await call('open:external', `${origin}${out.url}`);
      setOpened(true);
    });
  useEffect(() => {
    if (!opened || step !== 'account') return undefined;
    const timer = setInterval(() => read().catch(() => {}), 3000);
    return () => clearInterval(timer);
  }, [opened, step, read]);

  return (
    <Dialog label="Build with your own coding tool" onClose={() => !busy && onCancel()} onSubmit={send}>
      <h2>
        Let {tool} build {product}?
      </h2>
      {!found ? (
        <p className="muted" data-own-tool="reading">
          <Icon name="loader-circle" className="spin" /> Reading how {product} is built
        </p>
      ) : step === 'closed' ? (
        <p className="muted" data-own-tool="closed">
          {words || `Building with your own coding tool is not open for ${product} yet. Orkosi builds its tasks.`}
        </p>
      ) : (
        <>
          <p className="muted">
            Orkosi builds every task of a product until its owner says otherwise. Say yes once, and the tasks you take are built on this
            computer: Orkosi still checks, reviews and ships them, and a task you build yourself carries no build charge.
          </p>
          {step === 'name' && (
            <label className="field" data-own-tool="name">
              <span>Your GitHub user name</span>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus spellCheck={false} />
              <span className="muted">
                The code of {product} is on GitHub. Orkosi shares the repository with this name, so that git on this computer can read it
                and push the task&apos;s own branch.
              </span>
            </label>
          )}
          {step === 'account' && (
            <p className="muted" data-own-tool="account" data-opened={opened ? 'yes' : 'no'}>
              {opened
                ? 'GitHub is open in your browser. Agree there, then come back: this window goes on by itself.'
                : `The code of ${product} is on GitHub. Connect your GitHub account first: GitHub asks you to agree on its own page, and Orkosi shares the repository with that account, so that git on this computer can read it and push the task’s own branch.`}
            </p>
          )}
          {step === 'switch' && (
            <p className="muted" data-own-tool="switch">
              The repository is shared with <strong>{found.access.username}</strong> on GitHub. You may push branches that start with{' '}
              <span className="mono">{found.access.own_branch_prefix || 'own/'}</span>; the development and live branches stay closed, only
              Orkosi merges into them. If GitHub sends you an invitation to the repository, accept it.
            </p>
          )}
          {words && (
            <p className="warn" role="alert">
              {words}
            </p>
          )}
        </>
      )}
      <div className="row end">
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>
          {step === 'closed' ? 'Close' : 'Cancel'}
        </button>
        {step === 'account' && (
          <button type="button" className="btn btn-primary" onClick={connect} disabled={busy}>
            {opened ? 'Open GitHub again' : 'Connect GitHub in the browser'} <Icon name="external-link" size={12} />
          </button>
        )}
        {step === 'name' && (
          <button type="submit" className="btn btn-primary" disabled={busy || !name.trim()}>
            <Icon name={busy ? 'loader-circle' : 'check'} className={busy ? 'spin' : ''} /> {busy ? 'Saving' : 'Save the name'}
          </button>
        )}
        {step === 'switch' && (
          <button type="submit" className="btn btn-primary" disabled={busy}>
            <Icon name={busy ? 'loader-circle' : 'play'} className={busy ? 'spin' : ''} />{' '}
            {busy ? 'Opening the repository' : 'Yes, and take the task'}
          </button>
        )}
      </div>
    </Dialog>
  );
}
