/**
 * _parts.jsx — what the pages of the Product group share: the app behind the product in front, a code pane, a way to
 * the browser that says how to come back, and the words of a deploy.
 *
 *   GET /api/apps?limit=200      the apps of the workspace: a product's own routes want the app's id, not its slug
 */
import { useEffect, useRef, useState } from 'react';
import { createEditor } from '../../../editor.js';
import { call } from '../../../desktop.js';
import { api, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Failed, Icon, Loading, Page, fmt, toneOf, useLoad } from '../../kit.jsx';
import './product.css';

/** `/customer-apps/<id>` of the app in front. */
export const appPath = (app) => `/customer-apps/${seg(app.id)}`;

/**
 * Draws a page that is about the app behind the product: finds the app first, and says so plainly when the product
 * has none yet (one still being set up, or one that was brought in from elsewhere).
 */
export function withApp(Inside) {
  return function AppPage() {
    const { product, go } = useOrkosi();
    const apps = useLoad(() => api.get('/apps', { limit: 200 }), [product.slug]);
    const app = listOf(apps.data, 'apps').find((a) => a.slug === product.slug);
    // (keyed by the app: nothing one product's page held is left when another product comes in front)
    if (app) return <Inside key={app.id} app={app} />;
    return (
      <Page>
        {apps.error ? (
          <Failed error={apps.error} onRetry={apps.reload} />
        ) : apps.loading ? (
          <Loading />
        ) : (
          <Empty
            icon="package"
            title={`${product.name} has no app yet`}
            action={
              <button type="button" className="btn btn-sm" onClick={() => go('tasks', { new: true })}>
                Ask for a task
              </button>
            }
          >
            This page shows once Orkosi has set up the code and the hosting of this product.
          </Empty>
        )}
      </Page>
    );
  };
}

/**
 * The app's own code editor around one text. `handle` receives the editor (its `text()`, `markSaved()`, `goTo()`).
 * `base`: the text the change is drawn against.
 */
export function CodePane({ path, text, base = null, readOnly = false, line, onChange, onSave, handle, label }) {
  const host = useRef(null);
  const tell = useRef({});
  tell.current = { onChange, onSave };
  useEffect(() => {
    const editor = createEditor({
      parent: host.current,
      path,
      text: String(text ?? ''),
      base,
      readOnly,
      onChange: (dirty) => tell.current.onChange?.(dirty),
      onSave: () => tell.current.onSave?.(),
    });
    if (handle) handle.current = editor;
    if (line) editor.goTo(line);
    return () => {
      editor.destroy();
      if (handle) handle.current = null;
    };
  }, [path, text, base, readOnly, line, handle]);
  return <div className="pd-code" ref={host} aria-label={label || path} role="group" />;
}

/** Opens a page in the person's browser. */
export const openOut = (url) => call('open:external', url).catch(() => {});

/** A list that comes in pages of `size`: what was read so far, and the way to the next ones. */
export function usePages(read, deps) {
  const [page, setPage] = useState(1);
  const [older, setOlder] = useState([]);
  const state = useLoad(() => read(page), [...deps, page]);
  const next = (rows) => {
    setOlder((was) => [...was, ...rows]);
    setPage((n) => n + 1);
  };
  const restart = () => {
    setOlder([]);
    if (page === 1) state.reload();
    else setPage(1);
  };
  return { state, older, next, restart };
}

/** The title of the task a commit landed, or the first line of its message without the developers' `feat(scope):`. */
export function commitTitle(c) {
  if (c?.task_title) return c.task_title;
  const line = String(c?.message || c?.subject || c?.commit_message || '')
    .split('\n')[0]
    .replace(/^(feat|fix|chore|docs|style|refactor|perf|test|build|ci|revert)(\([^)]*\))?!?:\s*/i, '')
    .trim();
  return line ? line[0].toUpperCase() + line.slice(1) : 'A change';
}

/** What started a deploy, in words. */
const TRIGGERS = {
  push: 'A change to the code',
  promote: 'Published by a person',
  auto_promote: 'Published by itself',
  manual: 'Started by a person',
  redeploy: 'Deployed again',
  rollback: 'Went back to an earlier version',
  env_vars: 'Config vars changed',
  provision: 'First set up',
  resume: 'Resumed',
};
export const triggerWords = (trigger) => TRIGGERS[trigger] || (trigger ? fmt.words(trigger) : '');

/** A deploy a newer one took the place of. */
const STATE_WORDS = { superseded: 'Replaced', rolled_back: 'Taken back' };

/** The state of a deploy that still moves. */
export const isMoving = (status) => ['queued', 'building', 'pushing', 'deploying', 'verifying'].includes(status);

export function DeployBadge({ status }) {
  const tone = isMoving(status) ? 'info' : status === 'superseded' || status === 'rolled_back' ? 'muted' : toneOf(status);
  return (
    <Badge tone={tone}>
      {isMoving(status) && <Icon name="loader-circle" size={11} className="spin" />} {STATE_WORDS[status] || fmt.words(status)}
    </Badge>
  );
}

/** 2 min 14 s */
export function lasted(ms) {
  const s = Math.round(Number(ms) / 1000);
  if (!Number.isFinite(s) || s <= 0) return '';
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}

/** What an environment says of itself: the website's own words (views/preview). */
export function envWords(env, label) {
  const status = String(env?.status || '');
  if (!env) return { title: `${label} is not set up yet`, text: 'It appears here as soon as this environment is live.', tone: 'muted' };
  if (status === 'failed')
    return {
      title: `The last deploy to ${label} failed`,
      text: 'Nothing runs at this address until a deploy succeeds. The deploy log says what stopped it.',
      tone: 'bad',
    };
  if (status === 'paused') return { title: `${label} is paused`, text: 'Resume it and it answers again.', tone: 'warn' };
  if (status === 'provisioning' || status === 'pending')
    return { title: `${label} is being set up`, text: 'It appears here as soon as this environment is live.', tone: 'info' };
  if (!addressOf(env)) return { title: `${label} has no address yet`, text: '', tone: 'muted' };
  if (status === 'running') return { title: `${label} is live`, text: '', tone: 'ok' };
  return { title: `${label} is ${status ? status.replace(/_/g, ' ') : 'not running'}`, text: '', tone: 'muted' };
}

/** The address visitors use: the person's own domain when it is connected. */
export const addressOf = (env) => env?.public_url || (env?.custom_domain ? `https://${env.custom_domain}` : null) || env?.url || null;
export const bare = (url) =>
  String(url || '')
    .replace(/^https?:\/\//, '')
    .replace(/\/$/, '');
