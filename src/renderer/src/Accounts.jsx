/**
 * Accounts.jsx — more than one account of a coding tool, in Settings (main/accounts.js). An account is a folder of
 * the tool's own settings on this computer: the tool signs in there itself the first time it starts with it. The
 * one chosen here is the one a tool starts with from then on; a tool that runs keeps the one it started with.
 */
import { useEffect, useState } from 'react';
import { call } from './desktop.js';

export default function Accounts({ toast }) {
  const [tools, setTools] = useState(null);
  const [names, setNames] = useState({});
  useEffect(() => {
    call('accounts:list')
      .then(setTools)
      .catch(() => setTools([]));
  }, []);
  const ask = (channel, input) =>
    call(channel, input)
      .then(setTools)
      .catch((err) => toast(err.message));

  if (!tools?.length) return null;
  return (
    <div className="card">
      <h2>Accounts of a coding tool</h2>
      <p className="muted">
        A work account and a personal one, say. Each account is a folder of the tool&apos;s own settings on this computer: the tool signs in
        there itself, in its terminal, the first time it starts with it. Orkosi never sees that sign-in. The account chosen here is the one
        the tool starts with from now on; a tool that runs keeps its own.
      </p>
      <ul className="list accounts" aria-label="Accounts of a coding tool">
        {tools.map((t) => {
          const chosen = t.accounts.find((a) => a.id === t.current) || null;
          return (
            <li key={t.tool} className="account">
              <div className="row between">
                <strong>{t.name}</strong>
                <div className="row">
                  <select
                    className="input select select-sm"
                    aria-label={`Account of ${t.name}`}
                    value={t.current || ''}
                    onChange={(e) => ask('accounts:choose', { tool: t.tool, id: e.target.value || null })}
                  >
                    <option value="">The computer&apos;s own</option>
                    {t.accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                  {chosen && (
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      aria-label={`Take the account ${chosen.name} of ${t.name} out of the list`}
                      onClick={() => ask('accounts:remove', chosen.id)}
                    >
                      Take out of the list
                    </button>
                  )}
                </div>
              </div>
              {chosen && (
                <p className="muted account-where">
                  Its folder: <span className="mono">{chosen.dir}</span>. Taking the account out of the list leaves the folder: it holds the
                  tool&apos;s sign-in and its conversations, which are yours to delete.
                </p>
              )}
              <form
                className="row account-new"
                onSubmit={(event) => {
                  event.preventDefault();
                  // (a name that was refused stays in the field, to be changed)
                  call('accounts:add', { tool: t.tool, name: names[t.tool] || '' })
                    .then((now) => {
                      setTools(now);
                      setNames((n) => ({ ...n, [t.tool]: '' }));
                    })
                    .catch((err) => toast(err.message));
                }}
              >
                <input
                  className="input"
                  aria-label={`A new account of ${t.name}`}
                  placeholder="A name: Work, Personal…"
                  maxLength={30}
                  value={names[t.tool] || ''}
                  onChange={(e) => setNames((n) => ({ ...n, [t.tool]: e.target.value }))}
                />
                <button type="submit" className="btn btn-sm" disabled={!(names[t.tool] || '').trim()}>
                  Add an account
                </button>
              </form>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
