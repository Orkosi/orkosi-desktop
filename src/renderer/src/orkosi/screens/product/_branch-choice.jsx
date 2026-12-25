import { useState } from 'react';
import { suggestBranch, validWorkingName } from './editor-choice.js';

export function BranchChoice({ dev, prod, offer, names, busy, choose }) {
  const [name, setName] = useState(suggestBranch);
  const [remember, setRemember] = useState(true);
  const trimmed = name.trim();
  return (
    <div className="ok-stack">
      <strong>Where should changes go?</strong>
      <p className="muted">
        {dev === prod
          ? dev + ' is the live branch. Use a working branch.'
          : 'Use a working branch to review changes before they reach ' + dev + '.'}
      </p>
      <div className="row">
        <input className="input" aria-label="Working branch name" disabled={busy} value={name} onChange={(e) => setName(e.target.value)} />
        <button
          className="btn btn-primary"
          disabled={busy || !validWorkingName(trimmed, dev, prod)}
          onClick={() => choose(trimmed, remember)}
        >
          {names.includes(trimmed) ? 'Use this branch' : 'Create working branch'}
        </button>
        {offer && (
          <button className="btn" disabled={busy} onClick={() => choose(offer, remember)}>
            Continue on {offer}
          </button>
        )}
        {dev !== prod && (
          <button className="btn" disabled={busy} onClick={() => choose(null, remember)}>
            Edit directly on {dev}
          </button>
        )}
      </div>
      <label className="row">
        <input type="checkbox" checked={remember} disabled={busy} onChange={(e) => setRemember(e.target.checked)} />
        Remember for this product
      </label>
    </div>
  );
}
