/**
 * _social-settings.jsx: what happens to the posts by itself (the autopilot; a feed turned into posts and the plugs
 * are in _social-feeds.jsx and _social-plugs.jsx) and what is kept ready for them (posting times, signatures,
 * account sets, tags).
 * Routes (`/marketing/social`): GET/PUT /autopilot, POST /autopilot/run-now, GET/PUT /posting-times,
 * GET/POST/PATCH/DELETE /signatures, /account-sets and /tags.
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Facts, Field, Icon, Load, Panel, Rows, Toggle, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Checks, FormModal, Pick } from './_parts.jsx';
import { SOCIAL } from './_social-compose.jsx';
import { Feeds } from './_social-feeds.jsx';
import { Plugs } from './_social-plugs.jsx';
import { PostingTimes } from './_social-times.jsx';
import { Tags } from './_social-tags.jsx';
import { accountChoices, accountsSummary } from './_social-auto-parts.jsx';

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
                  options={accountChoices(accounts, { all: true })}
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
function Kept({ title, hint, path, one, fields, lineOf, deleteBody, disabled = '', toBody = (v) => v, toForm = (r) => r, extra }) {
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
        <button type="button" className="btn btn-sm" disabled={Boolean(disabled)} title={disabled || undefined} onClick={() => setForm({})}>
          <Icon name="plus" /> New {one}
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
                        title: `Delete the ${one} "${r.name || r.url}"?`,
                        body: deleteBody || 'Posts that were already made stay as they are.',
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
      <Feeds accounts={accounts} />
      <Plugs accounts={accounts} />
    </>
  );
}

export function SocialSettings({ accounts }) {
  return (
    <>
      <PostingTimes />
      <Kept
        title="Signatures"
        hint="A sign-off, a set of hashtags or a link you add under many posts."
        path="signatures"
        one="signature"
        deleteBody="Posts already scheduled lose it."
        lineOf={(s) =>
          `${s.body}${s.default_account_ids?.length ? ` · Default on ${accountsSummary(accounts, s.default_account_ids)}` : ''}`
        }
        fields={() => [
          { key: 'name', label: 'Name', required: true, max: 200 },
          {
            key: 'body',
            label: 'Text',
            type: 'area',
            required: true,
            hint: 'Added under the caption, after an empty line. It counts toward each network’s limit.',
          },
          {
            key: 'default_account_ids',
            label: 'Add it by default on',
            type: 'checks',
            options: accountChoices(accounts),
            hint: 'A post that picks no signature gets this one on the ticked accounts.',
          },
        ]}
      />
      <Kept
        title="Account sets"
        hint="Groups of accounts you post to together, picked in the composer with one click."
        path="account-sets"
        one="account set"
        deleteBody="The accounts stay connected."
        disabled={!accounts.length ? 'Connect an account first' : ''}
        lineOf={(s) => `${accountsSummary(accounts, s.account_ids)}${s.caption_template ? ` · Starts with: ${s.caption_template}` : ''}`}
        fields={() => [
          { key: 'name', label: 'Name', required: true, max: 200 },
          { key: 'account_ids', label: 'Accounts', type: 'checks', options: accountChoices(accounts), hint: 'Pick at least one.' },
          {
            key: 'caption_template',
            label: 'Caption to start from (optional)',
            type: 'area',
            hint: 'Fills the caption when it is still empty. A caption you already wrote is kept.',
          },
        ]}
      />
      <Tags />
    </>
  );
}
