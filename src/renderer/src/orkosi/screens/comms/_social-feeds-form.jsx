/**
 * _social-feeds-form.jsx: adding a feed or changing one (POST /feeds, PATCH /feeds/:id): its address with a "Test
 * feed" that reads it before anything is saved (POST /feeds/preview), the accounts it posts to, the post text with
 * its placeholders, and whether new items become drafts to approve or are scheduled into the queue. And the
 * history of a feed (GET /feeds/:id/items): what became of each item it has seen.
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Empty, Field, Icon, Load, Modal, Out, Skeleton, StatusBadge, Toggle, fmt, useLoad } from '../../kit.jsx';
import { Checks, Pick } from './_parts.jsx';
import { SOCIAL } from './_social-compose.jsx';
import {
  DEFAULT_TEMPLATE,
  FEED_ITEM_STATUS,
  FEED_MODES,
  TEMPLATE_PLACEHOLDERS,
  feedBody,
  feedForm,
  feedFormProblem,
  feedUrlProblem,
  renderTemplate,
  templateProblem,
} from './_social-automation.js';
import { Choices, Item, List, accountChoices } from './_social-auto-parts.jsx';

const IMPORT_CHOICES = [
  { id: '0', label: 'None: only what is published from now on' },
  { id: '1', label: 'The latest item' },
  { id: '3', label: 'The latest 3 items' },
  { id: '5', label: 'The latest 5 items' },
  { id: '10', label: 'The latest 10 items' },
];

/** What "Test feed" found: the feed's name, its latest items, and the newest written the way it would be posted. */
function Preview({ test, template, feedName }) {
  if (test.busy)
    return (
      <div className="sa-preview">
        <Skeleton lines={3} />
      </div>
    );
  if (test.error)
    return (
      <p className="cm-note is-bad" role="alert">
        {test.error}
      </p>
    );
  if (!test.result) return null;
  const items = test.result.items || [];
  const name = feedName || test.result.title || '';
  return (
    <div className="sa-preview" role="status">
      <p className="sa-who">
        <Icon name="circle-check" size={14} />
        <span>
          <strong>{test.result.title || 'This feed'}</strong> can be read: {fmt.num(test.result.item_count)}{' '}
          {test.result.item_count === 1 ? 'item' : 'items'} in it.
        </span>
      </p>
      {items.length === 0 ? (
        <p className="muted">It has no items yet. You can still add it: the first item it publishes becomes a post.</p>
      ) : (
        <>
          <p className="muted">Latest items</p>
          <ul>
            {items.slice(0, 5).map((item, i) => (
              <li key={`${item.link || item.title}-${i}`}>
                <span>{item.title || item.link}</span>
                {item.published_at && <span className="muted">{fmt.ago(item.published_at)}</span>}
              </li>
            ))}
          </ul>
          <p className="muted">How the newest one would be posted</p>
          <p className="cm-note">{renderTemplate(template, items[0], name)}</p>
        </>
      )}
    </div>
  );
}

export function FeedDialog({ feed = null, accounts = [], onSaved, onClose }) {
  const { product } = useOrkosi();
  const [form, setForm] = useState(() => feedForm(feed));
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [test, setTest] = useState({ busy: false, error: '', result: null });
  const set = (key) => (value) => setForm((cur) => ({ ...cur, [key]: value }));
  const urlProblem = feedUrlProblem(form.url);
  const textProblem = templateProblem(form.template);
  const problem = feedFormProblem(form);
  const choices = accountChoices(accounts, { keep: form.accountIds });
  const tryFeed = async () => {
    setTest({ busy: true, error: '', result: null });
    try {
      setTest({
        busy: false,
        error: '',
        result: itemOf(await api.post(`${SOCIAL}/feeds/preview`, { url: form.url.trim() }, undefined, { slow: true })),
      });
    } catch (err) {
      setTest({ busy: false, error: err.message, result: null });
    }
  };
  const submit = async () => {
    setTouched(true);
    if (problem) return;
    setBusy(true);
    setError('');
    try {
      await (feed
        ? api.patch(`${SOCIAL}/feeds/${feed.id}`, feedBody(form, { editing: true }))
        : api.post(`${SOCIAL}/feeds`, feedBody(form, { productSlug: product.slug }), undefined, { slow: true }));
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={feed ? 'Change the feed' : 'Add a feed'}
      hint="Each new item of the feed becomes a post on the accounts you choose. The feed is read by itself, all day."
      yes={feed ? 'Save changes' : 'Add feed'}
      busy={busy}
      disabled={touched && Boolean(problem)}
      onClose={onClose}
      onSubmit={submit}
    >
      <Field
        label="Feed address"
        hint="The RSS or Atom address of a blog or a news site. Most blogs have one at /feed or /rss."
        error={touched ? urlProblem : undefined}
      >
        <div className="sa-with-button">
          <input
            className="input"
            type="url"
            value={form.url}
            placeholder="https://yourshop.com/blog/feed"
            onChange={(e) => set('url')(e.target.value)}
            required
          />
          <button type="button" className="btn" disabled={Boolean(urlProblem) || test.busy} onClick={tryFeed}>
            <Icon name={test.busy ? 'loader-circle' : 'search'} className={test.busy ? 'spin' : ''} /> Test feed
          </button>
        </div>
      </Field>
      <Preview test={test} template={form.template} feedName={form.name.trim()} />
      <Field label="Name (optional)">
        <input
          className="input"
          maxLength={120}
          value={form.name}
          placeholder="The feed's own title when left empty"
          onChange={(e) => set('name')(e.target.value)}
        />
      </Field>
      <fieldset className="ok-field sa-fieldset" aria-label="Post to">
        <span className="ok-field-label">Post to</span>
        {choices.length ? (
          <Checks options={choices} value={form.accountIds} onChange={(ids) => set('accountIds')(ids.map(Number))} />
        ) : (
          <span className="muted">Connect an account first.</span>
        )}
        {touched && form.accountIds.length === 0 && choices.length > 0 && (
          <span className="ok-field-error">Choose at least one account to post to.</span>
        )}
      </fieldset>
      <Field
        label="Post text"
        hint={`Write it as you like and use ${TEMPLATE_PLACEHOLDERS.map((p) => `${p.token} for ${p.means}`).join(', ')}.`}
        error={textProblem || undefined}
      >
        <textarea
          className="textarea input"
          rows={3}
          maxLength={1000}
          value={form.template}
          placeholder={DEFAULT_TEMPLATE}
          onChange={(e) => set('template')(e.target.value)}
        />
      </Field>
      <fieldset className="ok-field sa-fieldset">
        <span className="ok-field-label">When a new item appears</span>
        <Choices name="When a new item appears" value={form.mode} onChange={set('mode')} options={FEED_MODES} />
      </fieldset>
      <Toggle checked={form.includeImage} onChange={set('includeImage')} label="Attach the item's picture when it has one" />
      <Toggle checked={form.shortenLinks} onChange={set('shortenLinks')} label="Shorten the link, so its clicks are counted" />
      {!feed && (
        <Field
          label="Items already in the feed"
          hint="Older items are never posted on their own. The ones you ask for here arrive as drafts, whatever you chose above."
        >
          <Pick
            label="Items already in the feed"
            value={String(form.importLatest)}
            onChange={(v) => set('importLatest')(Number(v))}
            options={IMPORT_CHOICES}
          />
        </Field>
      )}
      {touched && problem && (
        <p className="cm-note is-bad" role="alert">
          {problem}
        </p>
      )}
      {error && (
        <p className="cm-note is-bad" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}

/** What a feed did with each item it has seen, newest first: a post was created, the item was skipped (and why) or it failed. */
export function FeedHistory({ feed, onClose }) {
  const state = useLoad(() => api.get(`${SOCIAL}/feeds/${feed.id}/items`, { limit: 50 }), [feed.id]);
  return (
    <Modal title={`History of ${feed.name}`} hint="The latest items this feed has seen, and what became of each." onClose={onClose} wide>
      <Load
        state={state}
        skeleton={<Skeleton rows={3} cols={2} />}
        isEmpty={(b) => !listOf(b).length}
        empty={
          <Empty icon="history" title="Nothing yet">
            Items show up here once the feed has been read and it has something new.
          </Empty>
        }
      >
        {(body) => (
          <List label="Items of the feed">
            {listOf(body).map((item) => {
              const out = FEED_ITEM_STATUS[item.status] || FEED_ITEM_STATUS.claimed;
              return (
                <Item
                  key={item.id}
                  title={
                    <>
                      {item.title || item.link} <StatusBadge status={out.status} label={out.label} />
                    </>
                  }
                  lines={[
                    fmt.time(item.created_at),
                    item.detail ? (item.status === 'failed' ? { bad: true, text: item.detail } : item.detail) : null,
                  ]}
                  right={item.link && <Out href={item.link}>Open the item</Out>}
                />
              );
            })}
          </List>
        )}
      </Load>
    </Modal>
  );
}
