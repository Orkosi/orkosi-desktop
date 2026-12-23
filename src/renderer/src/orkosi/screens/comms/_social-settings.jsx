/**
 * _social-settings.jsx: what happens to the posts by itself (a feed turned into posts and the plugs, in
 * _social-feeds.jsx and _social-plugs.jsx; the autopilot stands over the tab, _social-autopilot.jsx) and what is kept
 * ready for them (posting times, signatures, account sets, tags).
 * Routes (`/marketing/social`): GET/PUT /posting-times, GET/POST/PATCH/DELETE /signatures, /account-sets and /tags.
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Facts, Field, Icon, Load, Panel, Rows, Toggle, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Checks, FormModal, Pick } from './_parts.jsx';
import { SOCIAL } from './_social-compose.jsx';
import { Feeds } from './_social-feeds.jsx';
import { Plugs } from './_social-plugs.jsx';
import { PostingTimes } from './_social-times.jsx';
import { Tags } from './_social-tags.jsx';
import { accountChoices, accountsSummary } from './_social-auto-parts.jsx';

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
