/**
 * _parts.jsx — what the pages of Hosting share: finding the hosting of the product in front, the state of its two
 * environments, the box a log is read in, and turning the pages of a long list.
 *
 * The routes under `/customer-apps/:appId` and `/apps/:appId` name the product's hosting, not the product:
 * `useOrkosi().product.appId`, the uuid (the server takes it on both, and keeps it as a domain's `app_id`).
 *   GET  /api/customer-apps/:appId/hosting           environments, plan, what is running
 *   POST /api/customer-apps/:appId/hosting/provision  "Set up hosting"
 */
import { useEffect, useRef, useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Failed, Icon, Loading, Page, Tabs, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { siteState } from './_words.js';
import { LEVEL_CODE, LEVEL_WORD, markIn } from './r2-host-logs.js';
import './hosting.css';
import './r2-host.css';

/** May the person change the workspace's settings (the server checks again). */
export const useCanManage = () => ['owner', 'admin'].includes(useOrkosi().role);

/** The product's hosting: children get `{ id, hub: '/customer-apps/<id>', own: '/apps/<id>' }`. */
export function WithApp({ children }) {
  const { product, reloadProducts } = useOrkosi();
  const { run, busy } = useAct();
  const id = product.appId;
  if (!id)
    return (
      <Page>
        <Empty
          icon="server"
          title="No hosting to show"
          action={
            <Btn icon="refresh-cw" busy={busy} onClick={() => run(reloadProducts)}>
              Look again
            </Btn>
          }
        >
          {product.name} gets its hosting when its first version is built.
        </Empty>
      </Page>
    );
  return children({ id, hub: `/customer-apps/${id}`, own: `/apps/${id}` });
}

/** Reads again every `ms` while `on` (something is being built, a log is followed) and the window is in front. */
export function useAgain(reload, ms, on) {
  const ask = useRef(reload);
  ask.current = reload;
  useEffect(() => {
    if (!on) return undefined;
    const timer = setInterval(() => document.hasFocus() && ask.current(true), ms);
    return () => clearInterval(timer);
  }, [ms, on]);
}

/** The hosting of the product; read again every ten seconds while a version is on its way. */
export function useHosting(app) {
  const state = useLoad(async () => itemOf(await api.get(`${app.hub}/hosting`)), [app.id]);
  useAgain(
    state.reload,
    10_000,
    (state.data?.environments || []).some((e) => e.active_deployment || ['provisioning', 'pending'].includes(e.status)),
  );
  return state;
}

/** Shows `children(hosting)` once there are environments; before that, what stands in the way and how to go on. */
export function HostingGate({ app, state, children }) {
  const { go } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  if (state.error) return <Failed error={state.error} onRetry={state.reload} />;
  if (state.data === undefined) return <Loading />;
  const { entitlement, environments = [] } = state.data;
  if (environments.length) return children(state.data);
  if (entitlement && !entitlement.allowed)
    return (
      <Empty
        icon="lock-keyhole"
        title="Hosting is not in your plan"
        action={
          <button type="button" className="btn btn-sm btn-primary" onClick={() => go('plan')}>
            See the plans
          </button>
        }
      >
        {entitlement.reason}
      </Empty>
    );
  const setUp = async () => {
    if (
      !(await confirm({
        title: 'Set up hosting?',
        body: 'Your product gets a test copy and a live site, each with its own address and database. It takes a few minutes.',
        yes: 'Set up hosting',
      }))
    )
      return;
    if (await run(() => api.post(`${app.hub}/hosting/provision`), 'Hosting is being set up.')) state.reload();
  };
  return (
    <>
      {asking}
      <Empty
        icon="server"
        title="No environment yet"
        action={
          <button type="button" className="btn btn-primary" disabled={busy} onClick={setUp}>
            Set up hosting
          </button>
        }
      >
        A product has a test copy (Development) and a live site (Production). Neither is set up yet.
      </Empty>
    </>
  );
}

export const EnvTabs = ({ value, onChange }) => (
  <Tabs
    label="Environment"
    value={value}
    onChange={onChange}
    items={[
      { id: 'prod', label: 'Production' },
      { id: 'dev', label: 'Development' },
    ]}
  />
);

/** The environment a page is about: the one it was opened with, else production. */
export function useEnv() {
  const { params } = useOrkosi();
  return useState(params?.env === 'dev' ? 'dev' : 'prod');
}

export function SiteBadge({ env }) {
  const [word, tone] = siteState(env);
  return <Badge tone={tone}>{word}</Badge>;
}

/** A sentence that needs to be seen: something is off, or is about to be. */
export const Note = ({ tone = 'info', icon, children }) => (
  <div className={`ho-note is-${tone}`} role={tone === 'bad' ? 'alert' : 'note'}>
    <Icon name={icon || (tone === 'info' ? 'info' : 'triangle-alert')} size={15} />
    <div>{children}</div>
  </div>
);

export const Btn = ({ icon, kind = '', busy, children, ...rest }) => (
  <button type="button" className={`btn btn-sm ${kind}`} {...rest} disabled={busy || rest.disabled}>
    {icon && <Icon name={icon} />} {children}
  </button>
);

/**
 * A log in a box of a fixed height. `lines`: `[{ t, level, message }]`, oldest first. It stays at the newest line
 * until the person scrolls up to read; then nothing moves under their eyes, and a button leads back to the newest.
 * `levels`: the level's own code in a fixed column (a server log); `mark`: the words to mark in each line.
 */
export function LogBox({ lines, label, empty = 'Nothing was written here yet.', tall = false, levels = false, mark = '' }) {
  const box = useRef(null);
  const [atEnd, setAtEnd] = useState(true);
  useEffect(() => {
    if (atEnd && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [lines, atEnd]);
  const watch = (e) => {
    const el = e.currentTarget;
    setAtEnd(el.scrollHeight - el.scrollTop - el.clientHeight < 30);
  };
  const newest = () => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
    setAtEnd(true);
  };
  return (
    <div className="ho-log-wrap">
      <div
        className={`ho-log ${tall ? 'is-tall' : ''} ${levels ? 'has-levels' : ''}`}
        ref={box}
        role="log"
        aria-label={label}
        tabIndex={0}
        onScroll={watch}
      >
        {lines.length ? (
          lines.map((line, n) => {
            const cut = mark ? markIn(line.message, mark) : null;
            return (
              <div key={`${line.t || ''}-${n}`} className={`ho-line is-${line.level || 'info'}`}>
                {line.t && <time>{clock(line.t)}</time>}
                {levels && (
                  <b
                    className="ho-level"
                    data-level={line.level || 'info'}
                    title={LEVEL_WORD[line.level] || LEVEL_WORD.info}
                    translate="no"
                  >
                    {LEVEL_CODE[line.level] || 'INFO'}
                  </b>
                )}
                <span>
                  {cut ? (
                    <>
                      {cut[0]}
                      <mark>{cut[1]}</mark>
                      {cut[2]}
                    </>
                  ) : (
                    line.message
                  )}
                </span>
              </div>
            );
          })
        ) : (
          <p className="muted">{empty}</p>
        )}
      </div>
      {!atEnd && lines.length > 0 && (
        <Btn icon="arrow-down-to-line" kind="ho-log-newest" onClick={newest}>
          Newest line
        </Btn>
      )}
    </div>
  );
}

/** 22 Dec 14:05:09: the seconds matter in a log. */
export function clock(value) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} ${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
}

/** Newer and Older under a list read by pages. */
export function Pager({ offset, limit, total, count, onChange }) {
  const more = total !== null && total !== undefined ? offset + count < total : count >= limit;
  if (!offset && !more) return null;
  return (
    <div className="ho-pager">
      <span className="muted">
        {fmt.num(offset + 1)} to {fmt.num(offset + count)}
        {total ? ` of ${fmt.num(total)}` : ''}
      </span>
      <Btn icon="arrow-left" disabled={!offset} onClick={() => onChange(Math.max(0, offset - limit))}>
        Newer
      </Btn>
      <Btn icon="arrow-right" disabled={!more} onClick={() => onChange(offset + limit)}>
        Older
      </Btn>
    </div>
  );
}

/** A choice from a short list, as the app's own control. `items`: `[[value, words]]`. */
export const Pick = ({ value, onChange, items, ...rest }) => (
  <select className="input" value={value} onChange={(e) => onChange(e.target.value)} {...rest}>
    {items.map(([id, words]) => (
      <option key={id} value={id}>
        {words}
      </option>
    ))}
  </select>
);
