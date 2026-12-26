/**
 * _inbox-guard.jsx: the comment guard: comments under the business's posts and ads that are hidden as soon as they
 * arrive, by instant rules or read by AI, and the list of what it did.
 * Routes (`/marketing/inbox/guard`, all with `product_slug`): GET, PUT, GET /log, POST /log/:id/undo, POST /test;
 * POST /marketing/inbox/messages/:id/moderate deletes one.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Field, Load, Panel, Stats, Table, Tabs, Toggle, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Checks, More, Pick, usePages, wordsOf } from './_parts.jsx';
import { INBOX, channelName } from './_threads.jsx';

const KINDS = {
  spam: 'Spam: adverts, repeated comments and "follow me" messages',
  scam: 'Scams: fake prizes, fake support and anyone asking for money or passwords',
  abuse: 'Insults and hate',
  competitor: 'Other businesses promoting themselves',
  negative: 'Complaints and criticism (most shops leave this off and answer them)',
};
/** What became of a comment the guard looked at. */
const STATE = {
  hidden: ['Hidden', 'ok'],
  failed: ['Could not be hidden', 'warn'],
  shown_again: ['Shown again', 'muted'],
  visible: ['Visible', 'muted'],
  showing: ['Being shown again', 'info'],
  deleted: ['Deleted', 'muted'],
};
const WHY = {
  link: 'Has a link',
  phone: 'Has a phone number',
  email: 'Has an e-mail address',
  keyword: 'Has one of your words',
  spam: 'AI read it as spam',
  scam: 'AI read it as a scam',
  abuse: 'AI read it as an insult or hate',
  competitor: 'AI read it as another business promoting itself',
  negative: 'AI read it as a complaint',
  hold: 'Hidden until someone looks at it',
};

function Log({ query }) {
  const [view, setView] = useState('hidden');
  const list = usePages((page) => api.get(`${INBOX}/guard/log`, { ...query, ...page, view }), [query.product_slug, view]);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const remove = async (row) => {
    const yes = await confirm({
      title: 'Delete this comment?',
      body: `It is deleted on ${channelName(row.network)}, for everyone and for good.`,
      yes: 'Delete',
      danger: true,
    });
    if (yes && (await run(() => api.post(`${INBOX}/messages/${row.message_id}/moderate`, { action: 'delete' }), 'Deleted.')))
      list.reload(true);
  };
  return (
    <Panel
      flush
      title={view === 'hidden' ? 'What the guard hid' : 'Every comment the guard looked at'}
      hint="Newest first. A comment you show again is never hidden by the guard a second time."
      actions={
        <Tabs
          label="Comment visibility"
          value={view}
          onChange={setView}
          items={[
            { id: 'hidden', label: 'Hidden' },
            { id: 'all', label: 'Every comment' },
          ]}
        />
      }
    >
      {asking}
      <Load state={list}>
        {() => (
          <>
            <Table
              label="Comments"
              rows={list.rows}
              empty="Every comment the guard hides is listed here, with the reason and a way to show it again."
              cols={[
                { key: 'text', label: 'Comment', render: (r) => r.text || 'This comment has no text.' },
                {
                  key: 'where',
                  label: 'Where',
                  render: (r) => `${channelName(r.network)}, under ${r.where === 'ad' ? 'an ad' : 'a post'}`,
                },
                { key: 'reason', label: 'Why', render: (r) => WHY[r.reason] || fmt.words(r.reason) || 'Nothing to hide' },
                {
                  key: 'state',
                  label: 'Now',
                  render: (r) => <Badge tone={(STATE[r.state] || ['', 'info'])[1]}>{(STATE[r.state] || ['Being hidden'])[0]}</Badge>,
                },
                { key: 'at', label: 'When', render: (r) => fmt.ago(r.commented_at || r.at) },
                {
                  key: 'do',
                  label: '',
                  align: 'right',
                  render: (r) => (
                    <span className="cm-actions">
                      {r.state === 'hidden' && r.verdict !== 'keep' && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={busy}
                          onClick={async () =>
                            (await run(() => api.post(`${INBOX}/guard/log/${r.id}/undo`), 'Everyone can see it again.')) &&
                            list.reload(true)
                          }
                        >
                          Show again
                        </button>
                      )}
                      {r.state !== 'deleted' && (
                        <button type="button" className="btn btn-sm" disabled={busy} onClick={() => remove(r)}>
                          Delete
                        </button>
                      )}
                    </span>
                  ),
                },
              ]}
            />
            <More list={list} />
          </>
        )}
      </Load>
    </Panel>
  );
}

function Settings({ data, query, onSaved }) {
  const [s, setS] = useState(data.settings);
  const [words, setWords] = useState((data.settings.keywords || []).join('\n'));
  const [sample, setSample] = useState('');
  const [verdict, setVerdict] = useState(null);
  const { run, busy } = useAct();
  const set = (key, v) => setS((old) => ({ ...old, [key]: v }));
  const save = async () => {
    const body = {
      enabled: s.enabled,
      scope: s.scope,
      hide_links: s.hide_links,
      hide_phones: s.hide_phones,
      hide_emails: s.hide_emails,
      keywords: wordsOf(words),
      ai_enabled: s.ai_enabled,
      ai_categories: s.ai_categories,
      hold_all: s.hold_all,
      notify: s.notify,
    };
    if (await run(() => api.put(`${INBOX}/guard`, body, query), 'Saved.')) onSaved();
  };
  return (
    <>
      <Panel
        title="Comment guard"
        hint="Hides unwanted comments on your posts and ads as soon as they arrive. The person who wrote it does not know."
        actions={
          <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={save}>
            Save
          </button>
        }
      >
        <div className="ok-form">
          <Toggle checked={s.enabled} label="Guard my comments" onChange={(v) => set('enabled', v)} />
          <Field label="Which comments">
            <Pick
              label="Which comments"
              value={s.scope}
              onChange={(v) => set('scope', v)}
              options={[
                { id: 'ads', label: 'Only comments under my ads' },
                { id: 'all', label: 'Every comment' },
              ]}
            />
          </Field>
          <Toggle
            checked={s.hide_links}
            label="Links"
            hint="A web address, also a short one such as bit.ly or wa.me."
            onChange={(v) => set('hide_links', v)}
          />
          <Toggle
            checked={s.hide_phones}
            label="Phone numbers"
            hint="Prices, dates and order numbers are not read as phones."
            onChange={(v) => set('hide_phones', v)}
          />
          <Toggle
            checked={s.hide_emails}
            label="E-mail addresses"
            hint='Also when the @ is written out as "(at)".'
            onChange={(v) => set('hide_emails', v)}
          />
          <Field
            label="Your words"
            hint={`One on each line, at most ${data.limits?.keywords || 200}. A comment with one of them is hidden.`}
          >
            <textarea className="textarea input" rows={3} value={words} onChange={(e) => setWords(e.target.value)} />
          </Field>
          <Toggle
            checked={s.ai_enabled}
            label="Let AI read what the rules leave"
            hint={
              data.price?.credits
                ? `${fmt.num(data.price.credits)} credits for each comment it reads. The instant rules are free.`
                : 'The instant rules are always free.'
            }
            onChange={(v) => set('ai_enabled', v)}
          />
          {s.ai_enabled && (
            <Checks
              options={(data.categories || []).map((c) => ({ id: c, label: KINDS[c] || fmt.words(c) }))}
              value={s.ai_categories}
              onChange={(v) => set('ai_categories', v)}
            />
          )}
          <Toggle
            checked={s.hold_all}
            label="Hide every new comment until somebody looks at it"
            hint="You show each one yourself, from the list below."
            onChange={(v) => set('hold_all', v)}
          />
          <Toggle checked={s.notify} label="Tell me when a comment is hidden" onChange={(v) => set('notify', v)} />
        </div>
      </Panel>
      <Panel title="Try it" hint="What the instant rules above would do with a comment. Free, and nothing is hidden.">
        <div className="row">
          <input
            className="input"
            aria-label="A sample comment"
            placeholder="Win a free phone at bit.ly/prize"
            value={sample}
            onChange={(e) => setSample(e.target.value)}
          />
          <button
            type="button"
            className="btn"
            disabled={busy || !sample.trim()}
            onClick={async () => {
              const out = await run(() =>
                api.post(
                  `${INBOX}/guard/test`,
                  {
                    text: sample,
                    hide_links: s.hide_links,
                    hide_phones: s.hide_phones,
                    hide_emails: s.hide_emails,
                    keywords: wordsOf(words),
                  },
                  query,
                ),
              );
              if (out) setVerdict(itemOf(out));
            }}
          >
            Try it
          </button>
        </div>
        {verdict && (
          <p>
            {verdict.hide
              ? `The instant rules would hide this comment. ${WHY[verdict.reason] || ''}`
              : 'The instant rules would leave this comment visible.'}
          </p>
        )}
      </Panel>
    </>
  );
}

export function Guard() {
  const { product } = useOrkosi();
  const query = { product_slug: product.slug };
  const guard = useLoad(() => api.get(`${INBOX}/guard`, query), [product.slug]);
  return (
    <Load state={guard}>
      {(body) => {
        const d = itemOf(body);
        const st = d.stats || {};
        return (
          <>
            {/* the website's tiles of the last 7 days (guard-model.js): hidden on ads overlaps the first two, so nothing is added up */}
            <Stats
              items={[
                { label: 'Hidden by the instant rules', value: fmt.num(st.hidden_by_rules || 0), hint: `Last ${st.days || 7} days` },
                { label: 'Hidden by AI', value: fmt.num(st.hidden_by_ai || 0), hint: `Of ${fmt.num(st.read_by_ai || 0)} it read` },
                { label: 'Hidden under your ads', value: fmt.num(st.hidden_on_ads || 0), hint: 'Counted in the two before' },
                { label: 'Could not be hidden', value: fmt.num(st.not_hidden || 0), tone: st.not_hidden ? 'bad' : undefined },
                { label: 'Shown again by you', value: fmt.num(st.shown_again || 0) },
                { label: 'Waiting for you', value: fmt.num(st.held_waiting || 0), tone: st.held_waiting ? 'warn' : undefined },
              ]}
            />
            <Settings data={d} query={query} onSaved={() => guard.reload(true)} />
            <Log query={query} />
          </>
        );
      }}
    </Load>
  );
}
