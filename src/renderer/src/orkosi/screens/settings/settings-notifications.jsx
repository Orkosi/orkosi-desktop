/**
 * Settings › Notifications: what Orkosi tells the person, where and how often; the owner also sets what every member
 * gets by default. In the app a notice is always on; required e-mails are always sent.
 * Routes: GET and PUT /notifications/preferences; the delivery, the channels and the questions are in
 * _notice-delivery.jsx. The product's app id comes from GET /billing/products.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Load, Page, Panel, SearchBox, useAct, useLoad } from '../../kit.jsx';
import { NotificationBell } from '../../NotificationBell.jsx';
import { Channels, Delivery, Questions } from './_notice-delivery.jsx';
import { INHERIT, KINDS, cadenceOptions, cellsOf, changesOf, commonValue } from './_notice-words.js';
import { Pick, appIdOf, plural } from './_parts.jsx';

export default function Notifications() {
  const { product } = useOrkosi();
  const [scope, setScope] = useState('all'); // every product, or the one chosen at the left
  const [workspace, setWorkspace] = useState(false); // the owner's defaults for every member
  const one = scope === 'one' && product ? product.slug : '';
  const state = useLoad(async () => {
    const appId = one ? await appIdOf(product) : null;
    if (one && !appId) throw new Error('This product has no rules of its own yet: it is not running at Orkosi.');
    return { ...itemOf(await api.get('/notifications/preferences', { app_id: appId || undefined })), appId };
  }, [one]);
  const read = () => state.reload(true);
  const everyone = workspace && Boolean(state.data?.can_edit_workspace);
  return (
    <Page actions={<NotificationBell full />}>
      <Questions />
      <Panel
        title={everyone ? 'What every member gets' : 'What you get'}
        hint={
          everyone
            ? 'For every member who has no rule of their own. In the app a notice is always on; account and billing e-mails are required.'
            : 'By default only what matters reaches you outside the app: what needs your answer, what finished or stopped, credits and outages.'
        }
        actions={
          <>
            {product && (
              <Pick
                value={scope}
                label="Products"
                options={[
                  ['all', 'All products'],
                  ['one', `Only ${product.name}`],
                ]}
                onChange={setScope}
              />
            )}
            {state.data?.can_edit_workspace && (
              <Pick
                value={everyone ? 'tenant' : 'user'}
                label="Whose rules"
                options={[
                  ['user', 'My rules'],
                  ['tenant', 'Rules for everyone'],
                ]}
                onChange={(v) => setWorkspace(v === 'tenant')}
              />
            )}
          </>
        }
      >
        <Load state={state}>
          {(doc) => <Rules key={`${one}:${everyone}`} doc={doc} everyone={everyone} productName={one ? product.name : ''} onSaved={read} />}
        </Load>
      </Panel>
      {state.data && (
        <>
          <Delivery doc={state.data} onSaved={read} />
          <Channels doc={state.data} onSaved={read} />
        </>
      )}
    </Page>
  );
}

function Rules({ doc, everyone, productName, onSaved }) {
  const { run, busy } = useAct();
  const [draft, setDraft] = useState({});
  const [open, setOpen] = useState('');
  const [q, setQ] = useState('');
  const events = doc.events || [];
  const cells = cellsOf(events, everyone);
  const changes = changesOf(cells, draft);
  const verified = (channel) => (doc.channels || []).some((c) => c.channel === channel && c.verified);
  // the owner may set a channel for everyone without having it; for oneself a channel comes first
  const off = { email: !everyone && !verified('email'), telegram: !everyone && !verified('telegram') };
  const missing = [off.email && 'e-mail', off.telegram && 'Telegram'].filter(Boolean);
  const words = q.trim().toLowerCase();
  const table = {
    cells,
    off,
    valueOf: (key) => draft[key] ?? cells[key].value,
    set: (keys, value) => setDraft({ ...draft, ...Object.fromEntries(keys.filter((k) => !cells[k].locked).map((k) => [k, value])) }),
  };
  const save = async () => {
    const out = await run(
      async () => {
        // the server takes 400 rules at a time
        for (let at = 0; at < changes.length; at += 400)
          await api.put('/notifications/preferences', {
            preferences: changes.slice(at, at + 400),
            scope: everyone ? 'tenant' : 'user',
            ...(doc.appId ? { app_id: Number(doc.appId) } : {}),
          });
        return true;
      },
      `Your rules are saved${productName ? ` for ${productName}` : ''}.`,
    );
    if (!out) return;
    setDraft({});
    onSaved();
  };
  const kinds = [...new Set([...Object.keys(KINDS), ...(doc.categories || [])])]
    .map((id) => ({ id, events: events.filter((e) => e.category === id && (!words || e.label.toLowerCase().includes(words))) }))
    .filter((k) => k.events.length);
  return (
    <>
      <div className="row between">
        <SearchBox value={q} onChange={setQ} placeholder="Find a notification" />
        {productName && <span className="muted">A rule left on Default follows your rules for all products.</span>}
      </div>
      <div className="st-matrix">
        <span className="muted">Notification</span>
        <span className="muted">E-mail</span>
        <span className="muted">Telegram</span>
        {kinds.map((kind) => (
          <Kind
            key={kind.id}
            kind={kind}
            table={table}
            open={Boolean(words) || open === kind.id}
            onOpen={() => setOpen(open === kind.id ? '' : kind.id)}
          />
        ))}
      </div>
      {!kinds.length && <p className="muted">No notification matches.</p>}
      <div className="st-save">
        <span className="muted">
          {changes.length
            ? plural(changes.length, 'rule') + ' changed'
            : missing.length
              ? `Turn on ${missing.join(' and ')} under Channels to set ${missing.length > 1 ? 'those columns' : 'that column'}.`
              : ''}
        </span>
        <button type="button" className="btn btn-ghost" disabled={!changes.length || busy} onClick={() => setDraft({})}>
          Discard
        </button>
        <button type="button" className="btn btn-primary" disabled={!changes.length || busy} onClick={save}>
          {everyone ? 'Save for everyone' : 'Save rules'}
        </button>
      </div>
    </>
  );
}

function Kind({ kind, table, open, onOpen }) {
  const [title, about] = KINDS[kind.id] || [kind.id.replace(/_/g, ' '), ''];
  return (
    <>
      <div className="st-group st-words">
        <span>{title}</span>
        <span className="muted">{about}</span>
        <button type="button" className="btn btn-sm btn-ghost st-more" aria-expanded={open} onClick={onOpen}>
          {open ? 'Hide' : 'Show'} {plural(kind.events.length, 'notification')}
        </button>
      </div>
      {['email', 'telegram'].map((channel) => {
        const value = commonValue(kind.events, channel, table.valueOf, table.cells);
        const keys = kind.events.map((e) => `${e.type}:${channel}`);
        const options = cadenceOptions(channel);
        return (
          <div key={channel} className="st-group">
            <Pick
              value={value}
              options={value ? options : [['', 'Mixed'], ...options]}
              label={`All ${title} by ${channel === 'email' ? 'e-mail' : 'Telegram'}`}
              disabled={table.off[channel] || keys.every((k) => table.cells[k].locked)}
              onChange={(v) => v && table.set(keys, v)}
            />
          </div>
        );
      })}
      {open && kind.events.map((e) => <Notice key={e.type} event={e} table={table} />)}
    </>
  );
}

function Notice({ event: e, table }) {
  const hint = e.transactional ? 'Required' : e.breakthrough ? 'Never waits for a digest' : e.digestable ? 'Routine' : '';
  return (
    <>
      <div className="st-words">
        <span>{e.label}</span>
        <span className="muted">
          {[hint, e.accountEmail && !e.transactional && 'e-mailed to your account address'].filter(Boolean).join(', ')}
        </span>
      </div>
      {['email', 'telegram'].map((channel) => {
        const key = `${e.type}:${channel}`;
        const cell = table.cells[key];
        if (cell.locked)
          return (
            <span key={channel} className="muted" title="Required e-mail: always sent at once">
              Always, instantly
            </span>
          );
        const value = table.valueOf(key);
        return (
          <Pick
            key={channel}
            value={value}
            options={cadenceOptions(channel, cell.value === INHERIT ? cell.effective : '')}
            label={`${e.label} by ${channel === 'email' ? 'e-mail' : 'Telegram'}`}
            disabled={table.off[channel] && !(channel === 'email' && e.accountEmail)}
            onChange={(v) => table.set([key], v)}
          />
        );
      })}
    </>
  );
}
