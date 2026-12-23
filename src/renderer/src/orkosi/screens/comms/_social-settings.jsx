/**
 * _social-settings.jsx: what happens to the posts by itself (the autopilot, a feed turned into posts) and what is kept
 * ready for them (posting times, signatures, account sets, tags).
 * Routes (`/marketing/social`): GET/PUT /autopilot, POST /autopilot/run-now, GET/POST /feeds, PATCH/DELETE /feeds/:id,
 * POST /feeds/:id/check, GET/PUT /posting-times, GET/POST/PATCH/DELETE /signatures, /account-sets and /tags.
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Facts, Field, Icon, Load, Panel, Rows, Toggle, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Checks, FormModal, Pick } from './_parts.jsx';
import { channelName } from './_threads.jsx';
import { SOCIAL } from './_social-compose.jsx';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const accountChoices = (accounts) =>
  accounts.map((a) => ({ id: a.id, label: `${channelName(a.platform)}: ${a.display_name || a.handle}` }));

function Autopilot({ accounts }) {
  const { product } = useOrkosi();
  const state = useLoad(() => api.get(`${SOCIAL}/autopilot`, { product_slug: product.slug }), [product.slug]);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  return (
    <Panel title="Autopilot" hint="Orkosi writes posts about your business and puts them on your accounts.">
      {asking}
      <Load state={state}>
        {(body) => {
          const d = itemOf(body);
          const s = d.settings;
          const save = async (more, done = 'Saved.') =>
            (await run(() => api.put(`${SOCIAL}/autopilot`, { product_slug: product.slug, ...more }), done)) && state.reload(true);
          return (
            <div className="ok-stack">
              <Toggle
                checked={s.enabled}
                disabled={busy || !d.platform_enabled || !accounts.length}
                label="Autopilot"
                hint={
                  !accounts.length
                    ? 'Connect an account first.'
                    : d.plan?.included === false
                      ? 'Not in your plan.'
                      : `Each post costs ${fmt.money(d.prices?.caption_cents)} to write and ${fmt.money(d.prices?.publish_cents)} to publish on each account.`
                }
                onChange={async (on) => {
                  if (
                    on &&
                    s.mode === 'publish' &&
                    !(await confirm({
                      title: 'Switch the autopilot on?',
                      body: 'It publishes on your accounts by itself, without asking you, and uses credits.',
                      yes: 'Switch it on',
                    }))
                  )
                    return;
                  save({ enabled: on }, on ? 'The autopilot is on.' : 'The autopilot is off.');
                }}
              />
              <div className="ok-form-row">
                <Field label="Before a post goes out">
                  <Pick
                    label="Before a post goes out"
                    value={s.mode}
                    disabled={busy}
                    onChange={async (mode) => {
                      if (
                        mode === 'publish' &&
                        s.enabled &&
                        !(await confirm({
                          title: 'Publish without asking you?',
                          body: 'From now on its posts go out by themselves, for everyone to see.',
                          yes: 'Publish by itself',
                        }))
                      )
                        return;
                      save({ mode });
                    }}
                    options={[
                      { id: 'approve', label: 'I approve each one' },
                      { id: 'publish', label: 'It publishes by itself' },
                    ]}
                  />
                </Field>
                <Field label="Posts a day">
                  <Pick
                    label="Posts a day"
                    value={String(s.posts_per_day || '')}
                    disabled={busy}
                    onChange={(v) => save({ posts_per_day: v ? Number(v) : null })}
                    options={[
                      { id: '', label: `As usual (${d.limits?.default_posts_per_day})` },
                      ...Array.from({ length: d.limits?.max_posts_per_day || 1 }, (_, n) => ({ id: String(n + 1), label: String(n + 1) })),
                    ]}
                  />
                </Field>
              </div>
              {accounts.length > 1 && (
                <Checks
                  options={accountChoices(accounts)}
                  value={s.account_ids || accounts.map((a) => a.id)}
                  onChange={(ids) => ids.length && save({ account_ids: ids.length === accounts.length ? null : ids })}
                />
              )}
              <Facts
                items={[
                  ['Today', `${fmt.num(d.usage?.today || 0)} written`],
                  ['This month', `${fmt.num(d.usage?.this_month || 0)} written`],
                  ['Waiting for you', d.usage?.waiting ? fmt.num(d.usage.waiting) : null],
                  ['Next post', fmt.time(d.next_post?.scheduled_at)],
                  ['Last post', fmt.time(d.last_post_at)],
                  ['Paused', d.paused?.message || d.paused?.reason],
                ]}
              />
              {s.enabled && (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={async () => {
                    const yes = await confirm({
                      title: 'Write the next post now?',
                      body: 'It uses credits, and one of today’s posts.',
                      yes: 'Write it',
                    });
                    if (
                      yes &&
                      (await run(
                        () => api.post(`${SOCIAL}/autopilot/run-now`, { product_slug: product.slug }),
                        'The next post was written.',
                      ))
                    )
                      state.reload(true);
                  }}
                >
                  Write the next one now
                </button>
              )}
            </div>
          );
        }}
      </Load>
    </Panel>
  );
}

/** A list of things kept ready, each made and changed in the same small form. */
function Kept({ title, hint, path, one, fields, lineOf, toBody = (v) => v, toForm = (r) => r, extra }) {
  const { product } = useOrkosi();
  const list = useLoad(() => api.get(`${SOCIAL}/${path}`, { product: product.slug }), [path, product.slug]);
  const [form, setForm] = useState(null);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  return (
    <Panel
      flush
      title={title}
      hint={hint}
      actions={
        <button type="button" className="btn btn-sm" onClick={() => setForm({})}>
          <Icon name="plus" /> Add
        </button>
      }
    >
      {asking}
      <Load state={list}>
        {(body) => (
          <Rows
            empty={`No ${one} yet.`}
            items={listOf(body).map((r) => ({
              id: r.id,
              title: r.name || r.url,
              sub: lineOf(r),
              right: (
                <>
                  {extra?.(r, { run, busy, reload: () => list.reload(true) })}
                  <button type="button" className="btn btn-sm" onClick={() => setForm(toForm(r))}>
                    Edit
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Delete ${r.name || r.url}`}
                    disabled={busy}
                    onClick={async () => {
                      const yes = await confirm({
                        title: `Delete this ${one}?`,
                        body: 'Posts that were already made stay as they are.',
                        yes: 'Delete',
                        danger: true,
                      });
                      if (yes && (await run(() => api.del(`${SOCIAL}/${path}/${r.id}`), 'Deleted.'))) list.reload(true);
                    }}
                  >
                    <Icon name="trash-2" />
                  </button>
                </>
              ),
            }))}
          />
        )}
      </Load>
      {form && (
        <FormModal
          title={form.id ? `Change the ${one}` : `New ${one}`}
          start={form}
          fields={fields(form)}
          onClose={() => setForm(null)}
          onSave={async (v) => {
            const next = toBody(v);
            await (form.id
              ? api.patch(`${SOCIAL}/${path}/${form.id}`, next)
              : api.post(`${SOCIAL}/${path}`, { ...next, product_slug: product.slug }));
            list.reload(true);
          }}
        />
      )}
    </Panel>
  );
}

export function Automations({ accounts }) {
  return (
    <>
      <Autopilot accounts={accounts} />
      <Kept
        title="Feeds"
        hint="A blog, a podcast or any RSS feed: each new entry becomes a post."
        path="feeds"
        one="feed"
        lineOf={(f) =>
          `${f.mode === 'schedule' ? 'Posts by itself' : 'Makes a draft'}${f.last_checked_at ? `, looked ${fmt.ago(f.last_checked_at)}` : ''}${f.last_error ? `. ${f.last_error}` : ''}`
        }
        fields={() => [
          { key: 'url', label: 'Address of the feed', type: 'url', required: true, placeholder: 'https://' },
          { key: 'name', label: 'Name', max: 120 },
          { key: 'account_ids', label: 'Post on', type: 'checks', options: accountChoices(accounts), none: 'Connect an account first.' },
          {
            key: 'mode',
            label: 'A new entry',
            type: 'select',
            options: [
              { id: 'draft', label: 'Becomes a draft' },
              { id: 'schedule', label: 'Goes out at the next posting time' },
            ],
          },
          { key: 'template', label: 'Words of the post', type: 'area', rows: 3, hint: 'You can write {title} and {link}.', empty: '' },
          { key: 'include_image', label: 'With the picture of the entry', type: 'toggle' },
        ]}
        extra={(f, { run, busy, reload }) => (
          <>
            <Badge tone={f.status === 'active' ? 'ok' : 'warn'}>{f.status === 'active' ? 'On' : fmt.words(f.status)}</Badge>
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              onClick={async () =>
                (await run(() => api.patch(`${SOCIAL}/feeds/${f.id}`, { status: f.status === 'active' ? 'paused' : 'active' }))) && reload()
              }
            >
              {f.status === 'active' ? 'Pause' : 'Resume'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              onClick={async () => (await run(() => api.post(`${SOCIAL}/feeds/${f.id}/check`), 'Looked for new entries.')) && reload()}
            >
              Look now
            </button>
          </>
        )}
      />
    </>
  );
}

function PostingTimes() {
  const { product } = useOrkosi();
  const state = useLoad(() => api.get(`${SOCIAL}/posting-times`, { product: product.slug }), [product.slug]);
  const [day, setDay] = useState('1');
  const [time, setTime] = useState('09:00');
  const { run, busy } = useAct();
  return (
    <Panel title="Posting times" hint="The queue fills these times, one post each.">
      <Load state={state}>
        {(body) => {
          const d = itemOf(body);
          const save = async (slots, timezone = d.timezone) =>
            (await run(() => api.put(`${SOCIAL}/posting-times`, { product_slug: product.slug, timezone, slots }), 'Saved.')) &&
            state.reload(true);
          const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
          return (
            <div className="ok-stack">
              {[1, 2, 3, 4, 5, 6, 0].map((w) => {
                const slots = d.slots.filter((s) => s.weekday === w);
                return slots.length ? (
                  <div key={w} className="cm-filters">
                    <span className="cm-weekday">{DAYS[w]}</span>
                    {slots.map((s) => (
                      <button
                        key={s.time}
                        type="button"
                        className="chip"
                        aria-label={`Take ${DAYS[w]} ${s.time} off`}
                        disabled={busy}
                        onClick={() => save(d.slots.filter((x) => x !== s))}
                      >
                        {s.time} <Icon name="x" size={11} />
                      </button>
                    ))}
                  </div>
                ) : null;
              })}
              {!d.slots.length && <p className="muted">No posting time yet. Add the ones when your people are online.</p>}
              <div className="cm-filters">
                <Pick label="Day" value={day} onChange={setDay} options={DAYS.map((label, n) => ({ id: String(n), label }))} />
                <input className="input cm-time" type="time" aria-label="Time" value={time} onChange={(e) => setTime(e.target.value)} />
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy || !time || d.slots.some((s) => s.weekday === Number(day) && s.time === time)}
                  onClick={() => save([...d.slots, { weekday: Number(day), time }])}
                >
                  Add this time
                </button>
                <span className="muted">Times are in {d.timezone}.</span>
                {here !== d.timezone && (
                  <button type="button" className="btn btn-sm" disabled={busy} onClick={() => save(d.slots, here)}>
                    Use {here}
                  </button>
                )}
              </div>
            </div>
          );
        }}
      </Load>
    </Panel>
  );
}

export function SocialSettings({ accounts }) {
  return (
    <>
      <PostingTimes />
      <Kept
        title="Signatures"
        hint="Words added at the end of a post."
        path="signatures"
        one="signature"
        lineOf={(s) => s.body}
        fields={() => [
          { key: 'name', label: 'Name', required: true, max: 200 },
          { key: 'body', label: 'Words', type: 'area', required: true },
          { key: 'default_account_ids', label: 'Always on', type: 'checks', options: accountChoices(accounts) },
        ]}
      />
      <Kept
        title="Account sets"
        hint="Accounts you post on together, with words to start from."
        path="account-sets"
        one="account set"
        lineOf={(s) =>
          accounts
            .filter((a) => s.account_ids?.includes(a.id))
            .map((a) => channelName(a.platform))
            .join(', ')
        }
        fields={() => [
          { key: 'name', label: 'Name', required: true, max: 200 },
          { key: 'account_ids', label: 'Accounts', type: 'checks', options: accountChoices(accounts) },
          { key: 'caption_template', label: 'Words to start from', type: 'area' },
        ]}
      />
      <Kept
        title="Tags"
        hint="To find the posts of a campaign again. Only your team sees them."
        path="tags"
        one="tag"
        lineOf={() => ''}
        fields={() => [
          { key: 'name', label: 'Name', required: true, max: 200 },
          { key: 'color', label: 'Colour', type: 'color' },
        ]}
        toForm={(t) => ({ ...t })}
      />
    </>
  );
}
