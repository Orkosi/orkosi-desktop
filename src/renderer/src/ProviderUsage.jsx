import { currentWindow as summary, stale } from './usage-evidence.mjs';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { call, desktop } from './desktop.js';
import { ToolIcon } from './ToolIcon.jsx';
import { Icon } from './icons.jsx';
import { api, itemOf } from './orkosi/api.js';
import { limitsAnswer, LIMITS_PATH, FRAME_KEYS, shareOf } from './orkosi/plan-limits.js';
import { dayOf, usedOf } from './worklist.js';
import { showPage } from './bus.js';
import Accounts from './Accounts.jsx';
import './provider-usage.css';

const sources = {
  remote: 'Orkosi workspace limits and credits',
  codex: 'Local Codex session records',
  claude: 'Local Claude records and live chat limits',
  cursor: 'Cursor · No connected quota source',
};
const names = { cursor: 'Cursor', codex: 'Codex', claude: 'Claude', remote: 'Orkosi' };
const compact = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });
const stamp = (n) => new Date(n).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const pct = (row) => (row ? (row.percent > 0 && row.percent < 0.01 ? '<0.01%' : Number(row.percent.toFixed(2)) + '%') : '—');
function Mark({ id }) {
  return id === 'remote' ? <Icon name="cloud" size={15} /> : <ToolIcon tool={id} size={15} />;
}

async function remoteUsage(includeModels) {
  const [limits, usage] = await Promise.all([
    api
      .get(LIMITS_PATH)
      .then(limitsAnswer)
      .catch(() => null),
    includeModels &&
      api
        .get('/credits/usage-breakdown', { days: 7 })
        .then(itemOf)
        .catch(() => null),
  ]);
  const windows = [];
  for (const limit of limits?.limits || []) {
    const share = shareOf(limit);
    if (!FRAME_KEYS.includes(limit.key) || share === null) continue;
    windows.push({ label: limit.label, percent: share * 100, reset: Date.parse(limit.resets_at) || null });
  }
  const models = Array.isArray(usage?.by_model)
    ? usage.by_model
        .filter((m) => typeof m?.model_label === 'string' && Number.isFinite(m.credits))
        .map((m) => [m.model_label, m.credits + ' credits'])
    : [];
  return { windows, plan: limits?.plan.name, at: limits || usage ? Date.now() : null, models };
}

function Details({ id, data, report, now, signedIn }) {
  const remote = id === 'remote';
  const models = remote
    ? report?.models
    : data?.models
        .filter((m) => m.tool === id)
        .map((m) => [m.model, (m.input + m.cacheWrite + m.cacheRead + m.output).toLocaleString() + ' tokens']);
  return (
    <section className="provider-details" id="provider-details" aria-label={names[id] + ' usage'}>
      <strong>
        <Mark id={id} />
        {id === 'codex' ? 'Codex · ChatGPT' : names[id]} · {report?.plan || 'Plan unavailable'}
      </strong>
      <p className="muted">
        {sources[id]}
        <br />
        {report?.at ? (remote ? 'Checked ' : 'Reported ') + stamp(report.at) : 'No quota report'}
      </p>
      {report?.windows?.length ? (
        report.windows.map((w, i) => {
          const old = stale({ ...w, at: w.at ?? report.at }, now);
          return (
            <div key={i} className="provider-window">
              <div>
                <b>{w.label}</b>
                <span>
                  {old ? 'Stale · ' : ''}
                  {pct(w)} used
                </span>
              </div>
              {w.at && w.at !== report.at && <small>Reported {stamp(w.at)}</small>}
              <progress aria-label={w.label + ' used'} max="100" value={w.percent} />
              <small>{w.reset ? (w.reset <= now ? 'Reset time passed · ' : 'Resets ') + stamp(w.reset) : 'Reset time unavailable'}</small>
            </div>
          );
        })
      ) : (
        <p>
          {id === 'cursor'
            ? 'Check usage in Cursor Settings → Usage. No individual quota report is available here.'
            : remote && !signedIn
              ? 'Sign in to see workspace usage.'
              : 'No verified quota windows available.'}
        </p>
      )}
      <p className="muted">
        {Number.isFinite(report?.apiCost)
          ? 'Open API chats · Claude cost estimate ' +
            report.apiCost.toLocaleString(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 6 })
          : 'On-demand cost unavailable'}
      </p>
      <b>{id === 'codex' ? 'By context model' : 'By model'} · Last 7 days</b>
      {!remote && <p className="muted">This account report does not show charges for individual tasks.</p>}
      {models?.length ? (
        models.map(([model, value], i) => (
          <div className="provider-model" key={i}>
            <span>{model}</span>
            <span>{value}</span>
          </div>
        ))
      ) : (
        <p className="muted">No model breakdown available.</p>
      )}
      {remote && signedIn && (
        <button
          type="button"
          className="link"
          onClick={(event) => {
            event.currentTarget.closest('dialog')?.close();
            showPage('credits');
          }}
        >
          Credit history
        </button>
      )}
    </section>
  );
}

export default function ProviderUsage({ signedIn, onHistory, toast, working }) {
  const [now, setNow] = useState(Date.now);
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [selected, select] = useState('codex');
  const [rev, refresh] = useState(0);
  const box = useRef(null);
  const reload = () => refresh((n) => n + 1);
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 30000);
    const again = setInterval(reload, 600000);
    const off = desktop.on('usage:changed', () => {
      setData(null);
      reload();
    });
    return () => {
      clearInterval(tick);
      clearInterval(again);
      off();
    };
  }, []);
  useEffect(() => {
    const timer = setTimeout(reload, working ? 60000 : 3000);
    return () => clearTimeout(timer);
  }, [working]);
  useEffect(() => {
    let live = true;
    setBusy(true);
    Promise.all([call('usage:read', { days: open ? 7 : 1 }).catch(() => null), signedIn ? remoteUsage(open).catch(() => null) : null]).then(
      ([local, remote]) => {
        if (!live) return;
        setData({ ...local, models: local?.models || [], remote, failed: !local });
        setNow(Date.now());
        setBusy(false);
      },
    );
    return () => {
      live = false;
    };
  }, [open, rev, signedIn]);
  useEffect(() => {
    if (open) box.current.showModal();
  }, [open]);
  // Expire the old meter at the provider boundary. Never guess the next window starts at zero.
  useEffect(() => {
    const resets = Object.keys(names)
      .flatMap((key) => data?.[key]?.windows || [])
      .map((w) => w.reset)
      .filter((t) => t > now);
    if (!resets.length) return undefined;
    const soonest = Math.min(...resets);
    if (soonest - now > 30000) return undefined;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(1, soonest - Date.now()));
    return () => clearTimeout(timer);
  }, [data, now]);
  const counts = usedOf(data, dayOf(now));
  const quotas = Object.keys(names).filter((id) => summary(data?.[id], now));
  const entries = quotas.length ? quotas : counts.map((t) => t.tool);
  const button = (
    <button type="button" className="icon-btn" aria-label="Refresh usage" title="Refresh usage" disabled={busy} onClick={reload}>
      <Icon name="refresh-cw" size={14} className={busy ? 'spin' : ''} />
    </button>
  );
  return (
    <>
      <div className="provider-foot">
        <button
          type="button"
          className="used-strip"
          aria-haspopup="dialog"
          aria-expanded={open}
          title={quotas.length ? 'Used in the first current quota window' : 'Tokens sent and written today'}
          onClick={() => {
            select(entries[0] || 'codex');
            setOpen(true);
          }}
        >
          <span className="used-word">{quotas.length ? 'Used' : counts.length ? 'Tokens today' : 'Usage'}</span>
          {(entries.length ? entries : ['cursor', 'codex', 'claude']).map((id) => (
            <span
              key={id}
              className="used-tool"
              data-tool={id}
              aria-label={
                names[id] +
                ' ' +
                (quotas.length ? pct(summary(data[id], now)) : (counts.find((t) => t.tool === id)?.tokens ?? 'unavailable'))
              }
            >
              <Mark id={id} />
              {quotas.length ? pct(summary(data[id], now)) : counts.length ? compact.format(counts.find((t) => t.tool === id).tokens) : '—'}
            </span>
          ))}
        </button>
        {button}
      </div>
      {open &&
        createPortal(
          <dialog
            className="provider-panel"
            ref={box}
            aria-label="Provider usage"
            onClose={() => setOpen(false)}
            onClick={(e) => {
              if (e.target === box.current) box.current.close();
            }}
          >
            <div className="provider-body">
              <header>
                <strong>Usage</strong>
                <span className="muted" role="status">
                  {busy ? 'Refreshing…' : data?.failed ? 'Local records unavailable' : data?.partial ? 'Partial records' : 'All agents'}
                </span>
                {button}
                <button type="button" className="icon-btn" aria-label="Close usage" onClick={() => box.current.close()}>
                  <Icon name="x" />
                </button>
              </header>
              <div className="provider-grid">
                <div className="provider-list">
                  {Object.entries(names).map(([id, name]) => {
                    const row = summary(data?.[id], now);
                    return (
                      <button
                        type="button"
                        key={id}
                        aria-controls="provider-details"
                        aria-pressed={selected === id}
                        onClick={() => select(id)}
                      >
                        <Mark id={id} />
                        <span>
                          {name}
                          {data?.[id]?.plan && <small> · {data[id].plan}</small>}
                        </span>
                        {row && <progress value={row.percent} max="100" aria-label={name + ' · ' + row.label + ' used'} />}
                        <b>{pct(row)}</b>
                        <Icon name="chevron-right" size={12} />
                      </button>
                    );
                  })}
                  <hr />
                  <button
                    type="button"
                    onClick={() => {
                      box.current.close();
                      onHistory();
                    }}
                  >
                    Usage details &amp; history
                  </button>
                  <button type="button" aria-pressed={selected === 'accounts'} onClick={() => select('accounts')}>
                    Manage accounts
                  </button>
                </div>
                {selected === 'accounts' ? (
                  <div id="provider-details">
                    <Accounts toast={toast} />
                  </div>
                ) : busy ? (
                  <p id="provider-details" role="status">
                    Reading reports…
                  </p>
                ) : (
                  <Details id={selected} data={data} report={data?.[selected]} now={now} signedIn={signedIn} />
                )}
              </div>
            </div>
          </dialog>,
          document.body,
        )}
    </>
  );
}
