/**
 * _parts.jsx — the one page every widget has: what it is and how it is doing, its switch, its settings (the fields the
 * server names), what it looks like on the customer's site, the words to paste on a website hosted elsewhere, and
 * where it runs. A page file names its widget and adds what is its own.
 *
 *   GET   /api/customer-apps/:appId/widgets               { data: [widget], meta: { stale } }
 *   PATCH /api/customer-apps/:appId/widgets/:id           { enabled } or { settings: { … } }, answers the widget
 *   POST  /api/customer-apps/:appId/widgets/messenger/test   one message, written as a visitor writes it
 *   GET   /api/customer-apps/:appId/embed                 the tag, and the element of each part
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Columns, Empty, Field, Icon, Load, Page, Panel, Skeleton, Toggle, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Choice, Note, Snippet, WithApp, pageForPath, useApp } from '../integrations/_app.jsx';
import { versionChip } from '../integrations/_r2-integ-catalogue.js';
import '../integrations/integrations.css';
import { Preview } from './_preview.jsx';
import { describe, settingOf, settingsOf, staleLine, surfaceOf, usesLine, viewOf, waysOf } from './_words.js';
import './widgets.css';

const REREAD_MS = 1500;
const REREADS = 3;

/**
 * The widgets of the product in front. A change answers the widget as it now is, and the list read right after can
 * still be the one from before (the repository host lags by seconds): the answer is shown until the list agrees.
 */
export function useWidgets() {
  const app = useApp();
  const state = useLoad(() => api.get(`${app.base}/widgets`), [app.base], { skip: !app.base });
  const { run, busy } = useAct();
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const { setData } = state;
  const put = useCallback(
    (body, answer) => setData({ ...body, data: listOf(body).map((w) => (w.id === answer.id ? { ...w, ...answer } : w)) }),
    [setData],
  );
  const change = async (widget, body, done) => {
    const out = await run(() => api.patch(`${app.base}/widgets/${seg(widget.id)}`, body), done);
    const answer = itemOf(out);
    if (!answer?.id) return false;
    clearTimeout(timer.current);
    setData((now) => ({ ...now, data: listOf(now).map((w) => (w.id === answer.id ? { ...w, ...answer } : w)) }));
    let left = REREADS;
    const again = async () => {
      left -= 1;
      const body2 = await api.get(`${app.base}/widgets`).catch(() => null);
      const row = listOf(body2).find((w) => w.id === answer.id);
      const behind = !answer.pending && row && !row.pending && Boolean(row.enabled) !== Boolean(answer.enabled);
      if (body2 && !behind) return setData(body2);
      if (body2) put(body2, answer);
      if (left > 0) timer.current = setTimeout(again, REREAD_MS);
      return undefined;
    };
    timer.current = setTimeout(again, REREAD_MS);
    return true;
  };
  return { app, state, change, busy };
}

/** The switch of a widget; switching off something visitors see now is asked first. */
export function useSwitch(change) {
  const [confirm, asking] = useConfirm();
  const turn = async (widget, on) => {
    if (
      !on &&
      !(await confirm({
        title: `Switch ${widget.name} off?`,
        body: 'It disappears from your site within a few minutes. Off keeps your data, and you can switch it on again.',
        yes: 'Switch off',
      }))
    )
      return false;
    return change(widget, { enabled: on }, on ? `${widget.name} is on.` : `${widget.name} is off.`);
  };
  return [turn, asking];
}

/** The one thing a widget still needs before it works. */
export function NextStep({ widget, view, busy, change, onSettings }) {
  const { go } = useOrkosi();
  if (view.action === 'install' || view.action === 'retry')
    return (
      <button
        type="button"
        className="btn btn-sm btn-primary"
        disabled={busy}
        onClick={() => change(widget, { enabled: true }, `${widget.name} is being installed.`)}
      >
        {view.action === 'retry' ? 'Retry' : 'Install'}
      </button>
    );
  const to = {
    update: ['settings', 'Update template'],
    change: ['pull-requests', 'See the change'],
    set_up: [surfaceOf(widget), 'Set up'],
  }[view.action];
  if (!to) return null;
  const page = pageForPath(to[0]);
  if (!page && !onSettings) return null;
  return (
    <button type="button" className="btn btn-sm" onClick={() => (page ? go(page.id) : onSettings())}>
      {to[1]}
    </button>
  );
}

/** A setting that is written: typed or pasted, saved with its own button. */
function TextSetting({ name, field, value, busy, onSave }) {
  const saved = String(value ?? '');
  const [text, setText] = useState(saved);
  const [wrong, setWrong] = useState('');
  useEffect(() => setText(saved), [saved]);
  const label = field.label || name;
  const long = field.max > 120 && field.max < 2048;
  const Box = long ? 'textarea' : 'input';
  const save = (e) => {
    e.preventDefault();
    const next = settingOf(text, field);
    setWrong(next.ok ? '' : `That is not a ${label.toLowerCase()}. ${field.hint || ''}`.trim());
    if (next.ok) onSave({ [name]: next.value });
  };
  return (
    <form className="wg-setting" onSubmit={save}>
      <Field label={label} hint={field.hint} error={wrong}>
        <Box
          className={`input ${long ? 'in-area' : ''}`}
          name={name}
          value={text}
          maxLength={field.max || 2048}
          disabled={busy}
          onChange={(e) => setText(e.target.value)}
        />
      </Field>
      <button type="submit" className="btn btn-sm" disabled={busy || text.trim() === saved}>
        Save
      </button>
    </form>
  );
}

function Setting({ name, field, value, busy, onSave }) {
  const label = field.label || name;
  if (field.type === 'boolean')
    return <Toggle checked={value} disabled={busy} label={label} hint={field.hint} onChange={(on) => onSave({ [name]: on })} />;
  if (field.type === 'enum')
    return (
      <div className="ok-field">
        <span className="ok-field-label">{label}</span>
        <Choice
          label={label}
          value={value}
          disabled={busy}
          items={(field.values || []).map((v) => ({ id: v, label: field.labels?.[v] || wordsOf(v) }))}
          onChange={(v) => v !== value && onSave({ [name]: v })}
        />
        {field.hint && <span className="muted">{field.hint}</span>}
      </div>
    );
  if (field.type === 'string' || field.type === 'number')
    return <TextSetting name={name} field={field} value={value} busy={busy} onSave={onSave} />;
  return (
    <div className="in-split">
      <span>{label}</span>
      <span className="muted">{field.type === 'secret' ? 'hidden' : (value ?? 'not set')}</span>
    </div>
  );
}
const wordsOf = (v) => {
  const s = String(v).replace(/[-_]+/g, ' ');
  return s[0].toUpperCase() + s.slice(1);
};

function Settings({ widget, busy, change }) {
  const fields = Object.entries(widget.settings_schema || {});
  const values = settingsOf(widget);
  if (!fields.length)
    return (
      <Panel title="Settings">
        <p className="muted">Nothing to set. This widget works as it comes.</p>
      </Panel>
    );
  return (
    <Panel title="Settings" hint={widget.installed ? undefined : 'Settings open once the widget is installed.'}>
      {fields.map(([name, field]) => (
        <Setting
          key={name}
          name={name}
          field={field}
          value={values[name]}
          busy={busy || !widget.installed}
          onSave={(settings) => change(widget, { settings }, 'Saved. Your site shows the change within a few minutes.')}
        />
      ))}
    </Panel>
  );
}

const IN_USE = { on: ['In use', 'ok'], off: ['Not in use', 'muted'], none: ['Not available yet', 'muted'] };

function WhereItRuns({ widget }) {
  const { go } = useOrkosi();
  const ways = waysOf(widget.delivery);
  if (!ways.length) return null;
  const both = ways.every((w) => w.status !== 'none');
  return (
    <Panel
      title="Where it runs"
      hint={
        both
          ? 'There are two ways onto a website. What you see and do in this app is the same for both.'
          : 'Today it runs on a site hosted here.'
      }
    >
      <ul className="in-cards">
        {ways.map((way) => (
          <li key={way.id} className="in-card">
            <div className="in-card-head">
              <Icon name={way.id === 'hosted' ? 'boxes' : 'globe'} />
              <strong>{way.title}</strong>
              {IN_USE[way.status] && <Badge tone={IN_USE[way.status][1]}>{IN_USE[way.status][0]}</Badge>}
            </div>
            <p className="muted">{way.words}</p>
            {way.note && <p className="muted">{way.note}</p>}
            {way.actions.length > 0 && (
              <div className="row">
                {way.actions.map((a) => {
                  const page = pageForPath(a.path);
                  return page ? (
                    <button key={a.label} type="button" className="btn btn-sm" onClick={() => go(page.id)}>
                      {a.label}
                    </button>
                  ) : null;
                })}
              </div>
            )}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** The words for a website hosted elsewhere: the one tag, and the element of this part where it has one. */
function ForYourSite({ base, widget, part }) {
  const embed = useLoad(() => api.get(`${base}/embed`), [base, widget.enabled]);
  if (!widget.delivery?.external?.how?.includes('tag')) return null;
  return (
    <Panel title="On a website hosted somewhere else" hint="Paste the tag once, before the end of the page's head. It serves every widget.">
      <Load state={embed}>
        {(body) => {
          const { tag, parts } = itemOf(body);
          const element = part && parts?.[part]?.element;
          return (
            <>
              <Snippet text={tag.snippet} label="Copy the tag" />
              {element && <Snippet title="Then this, where it should show:" text={element} label="Copy the element" />}
            </>
          );
        }}
      </Load>
    </Panel>
  );
}

/** One message written the way the bubble of the site writes it, then read in Chats. */
function TestMessage({ base }) {
  const { go } = useOrkosi();
  const { run, busy } = useAct();
  const [sent, setSent] = useState(false);
  return (
    <>
      <div className="row">
        <button
          type="button"
          className="btn btn-sm"
          disabled={busy}
          onClick={async () => setSent(Boolean(await run(() => api.post(`${base}/widgets/messenger/test`), 'Test message sent.')))}
        >
          <Icon name="send" /> Send a test message
        </button>
      </div>
      {sent && (
        <Note tone="ok" icon="circle-check">
          Test message sent. It is waiting in{' '}
          <button type="button" className="ok-out" onClick={() => go('user-chats')}>
            Chats
          </button>
        </Note>
      )}
    </>
  );
}

/**
 * The page of one widget. `id`: the widget's; `part`: its element in the embed answer, for one that is placed on a
 * page; `openLabel`: the words of the button to where its content is managed; `extra`: what only this page has.
 * @param {{ id: string, part?: string, openLabel?: string, extra?: (widget: any) => any }} props
 */
export function WidgetPage({ id, part, openLabel, extra }) {
  const { go, product } = useOrkosi();
  const { app, state, change, busy } = useWidgets();
  const [turn, asking] = useSwitch(change);
  const widget = listOf(state.data).find((w) => w.id === id);
  const view = widget && viewOf(widget);
  const surface = widget && pageForPath(surfaceOf(widget));
  const stale = state.data?.meta?.stale;
  return (
    <Page
      actions={
        surface && (
          <button type="button" className="btn" onClick={() => go(surface.id)}>
            {openLabel || `Open ${surface.label}`}
          </button>
        )
      }
    >
      {asking}
      <WithApp app={app} none="Widgets appear once the product is set up.">
        <Load
          state={state}
          skeleton={
            <Columns wide>
              <Skeleton card />
              <Skeleton height={280} />
            </Columns>
          }
          isEmpty={() => !widget}
          empty={
            <Empty icon="blocks" title="Not on this product">
              This product&apos;s template has no such widget.
            </Empty>
          }
        >
          {() => (
            <>
              {stale && <Note icon="clock">{staleLine(stale)}</Note>}
              <Columns wide>
                <div className="ok-stack">
                  <Panel
                    title="Overview"
                    actions={
                      <div className="row">
                        {versionChip(widget) && <Badge status="version">{versionChip(widget)}</Badge>}
                        <Badge tone={view.pill[1]}>{view.pill[0]}</Badge>
                      </div>
                    }
                  >
                    <p>{describe(widget)}</p>
                    <Toggle
                      checked={widget.enabled}
                      disabled={busy || !view.canSwitch}
                      label={widget.enabled ? 'On' : 'Off'}
                      hint={view.reason}
                      onChange={(on) => turn(widget, on)}
                    />
                    <div className="row wg-next">
                      <NextStep widget={widget} view={view} busy={busy} change={change} />
                    </div>
                    {view.action === 'test' && <TestMessage base={app.base} />}
                    {widget.installed && widget.update_available && (
                      <Note
                        action={
                          <button type="button" className="btn btn-sm" onClick={() => go('environments')}>
                            Update the template
                          </button>
                        }
                      >
                        New version {widget.latest_version} available.
                      </Note>
                    )}
                    <p className="muted wg-small">
                      {usesLine(widget.permissions)}.{' '}
                      {widget.shipping === 'built_in' ? 'Ships with your template.' : `Version ${widget.version || 'not known'}.`}
                      {widget.embed ? ` Shown at ${String(widget.embed).replace(/^route:/, '')}.` : ''}
                    </p>
                  </Panel>
                  <Settings widget={widget} busy={busy} change={change} />
                </div>
                <div className="ok-stack">
                  <Panel
                    title="Preview"
                    hint={widget.enabled ? 'How a visitor sees it, drawn from the settings.' : 'Off: a visitor does not see it.'}
                  >
                    <Preview widget={widget} product={product} />
                  </Panel>
                  {extra?.(widget)}
                </div>
              </Columns>
              <WhereItRuns widget={widget} />
              <ForYourSite base={app.base} widget={widget} part={part} />
            </>
          )}
        </Load>
      </WithApp>
    </Page>
  );
}
