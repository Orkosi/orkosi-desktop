/**
 * social.jsx: Social. Writing posts for the connected accounts, the month they go out in, what they did, who talks
 * about the business, what happens by itself, and the accounts.
 * Routes (`/marketing/social`): GET /accounts, /platforms, /accounts/connect/:platform (the network's own page, opened
 * in the browser), POST /accounts/credentials, /accounts/:id/refresh, /pause and /resume, DELETE /accounts/:id; the
 * sections name their own (`_social-*.jsx`).
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg, totalOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Icon, Load, Page, Panel, Rows, Skeleton, Tabs, fmt, useAct, useConfirm, useLoad, useTab } from '../../kit.jsx';
import { BrowserStep, FormModal } from './_parts.jsx';
import { channelName } from './_threads.jsx';
import { Compose, SOCIAL } from './_social-compose.jsx';
import { Calendar, PostList } from './_social-posts.jsx';
import { PostPage } from './_social-post.jsx';
import { Analytics, Mentions } from './_social-numbers.jsx';
import { Automations, SocialSettings } from './_social-settings.jsx';

const STATE = {
  active: ['Connected', 'ok'],
  pending: ['Being set up', 'info'],
  expired: ['Connect it again', 'bad'],
  disconnected: ['Not connected', 'bad'],
  error: ['Needs a look', 'bad'],
  paused: ['Paused', 'warn'],
};

function Accounts({ accounts, platforms, onChanged }) {
  const { product } = useOrkosi();
  const [form, setForm] = useState(null);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const act = async (work, done) => (await run(work, done)) && onChanged();
  const connect = (id, account) => async () =>
    itemOf(await api.get(`${SOCIAL}/accounts/connect/${seg(id)}`, { product_slug: product.slug, account }))?.url;
  const way = (p) => {
    if (p.soon_reason || p.awaiting_review) return <span className="muted">{p.soon_reason || 'Soon'}</span>;
    if (p.configured === false) return <span className="muted">Not available yet</span>;
    if (p.connect?.mode === 'credentials')
      return (
        <button type="button" className="btn btn-sm" onClick={() => setForm(p)}>
          Connect
        </button>
      );
    if (p.connect?.accounts?.length)
      return p.connect.accounts.map((a) =>
        a.soon_reason ? (
          <span key={a.id} className="muted">
            {a.label}: {a.soon_reason}
          </span>
        ) : (
          <BrowserStep key={a.id} label={`Connect: ${a.label}`} url={connect(p.id, a.id)} onAgain={onChanged} />
        ),
      );
    return <BrowserStep label="Connect in the browser" url={connect(p.id)} onAgain={onChanged} />;
  };
  return (
    <>
      {asking}
      <Panel flush title="Your accounts" hint="Your posts go out through these.">
        <Rows
          empty="No account is connected yet. Pick a network below."
          items={accounts.map((a) => ({
            id: a.id,
            picture: a.avatar_url,
            icon: 'at-sign',
            title: `${channelName(a.platform)}: ${a.display_name || a.handle}`,
            sub: a.last_error || a.handle,
            right: (
              <>
                <Badge tone={STATE[a.status]?.[1]}>{STATE[a.status]?.[0] || fmt.words(a.status)}</Badge>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={() => act(() => api.post(`${SOCIAL}/accounts/${a.id}/refresh`), 'Checked with the network.')}
                >
                  Check
                </button>
                {(a.status === 'active' || a.status === 'paused') && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busy}
                    onClick={() =>
                      act(
                        () => api.post(`${SOCIAL}/accounts/${a.id}/${a.status === 'paused' ? 'resume' : 'pause'}`),
                        a.status === 'paused' ? 'Posts go out here again.' : 'Nothing goes out here until you resume it.',
                      )
                    }
                  >
                    {a.status === 'paused' ? 'Resume' : 'Pause'}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={async () =>
                    (await confirm({
                      title: `Disconnect ${a.display_name || a.handle}?`,
                      body: 'Posts scheduled for it do not go out, and its messages no longer arrive in the inbox. What is already on the network stays there.',
                      yes: 'Disconnect',
                      danger: true,
                    })) && act(() => api.del(`${SOCIAL}/accounts/${a.id}`), 'Disconnected.')
                  }
                >
                  Disconnect
                </button>
              </>
            ),
          }))}
        />
      </Panel>
      <Panel
        flush
        title="Connect a network"
        hint="The network asks for your permission on its own page, in your browser. Then come back here."
      >
        <Rows items={platforms.map((p) => ({ id: p.id, icon: 'plus', title: p.label, right: way(p) }))} />
      </Panel>
      {form && (
        <FormModal
          title={`Connect ${form.label}`}
          yes="Connect"
          fields={(form.connect.fields || []).map((f) => ({
            key: f.key,
            label: f.label,
            required: f.required,
            placeholder: f.placeholder,
            type: f.secret ? 'password' : 'text',
            empty: '',
          }))}
          onClose={() => setForm(null)}
          onSave={async (credentials) => {
            await api.post(`${SOCIAL}/accounts/credentials`, { platform: form.id, credentials, product_slug: product.slug });
            onChanged();
          }}
        />
      )}
    </>
  );
}

const TABS = ['compose', 'calendar', 'posts', 'analytics', 'mentions', 'automations', 'settings', 'accounts'];
/** What each tab looks like while the accounts are read: the shape of what is coming, not one spinner for all. */
const WAITING = {
  compose: <Skeleton lines={6} />,
  analytics: <Skeleton tiles={4} />,
  mentions: <Skeleton rows={4} cols={3} />,
  automations: <Skeleton card />,
  settings: <Skeleton card />,
  accounts: <Skeleton rows={3} cols={3} />,
};

export default function Social() {
  const { product, params } = useOrkosi();
  // (the tab is kept in the page's params: Calendar and Posts can be opened by a "go to", and the arrows return to them)
  const [tab, setTab] = useTab(TABS, 'posts');
  const [open, setOpen] = useState(params?.post || null);
  const [draft, setDraft] = useState(null); // the post being changed, or what a new one starts with
  const state = useLoad(
    () => Promise.all([api.get(`${SOCIAL}/accounts`, { product_slug: product.slug }), api.get(`${SOCIAL}/platforms`)]),
    [product.slug],
  );
  // (how many posts there are, for the tab's count: the first page's total, not a second list)
  const posts = useLoad(() => api.get(`${SOCIAL}/posts`, { product: product.slug, limit: 1 }), [product.slug]);
  const [accounts, platforms] = (state.data || [null, null]).map((b) => listOf(b));
  const choose = (id) => {
    setTab(id);
    setDraft(null);
  };
  const write = (next = null) => {
    setDraft(next);
    setOpen(null);
    setTab('compose');
  };
  if (open)
    return <PostPage key={open} id={open} onBack={() => setOpen(null)} onOpen={(p) => setOpen(p.id)} onEdit={(p) => write({ post: p })} />;
  return (
    <Page
      actions={
        tab !== 'compose' && (
          <button type="button" className="btn btn-sm btn-primary" onClick={() => write()}>
            <Icon name="square-pen" /> New post
          </button>
        )
      }
    >
      <Tabs
        label="Social"
        value={tab}
        onChange={choose}
        items={[
          { id: 'compose', label: 'Compose' },
          { id: 'calendar', label: 'Calendar' },
          { id: 'posts', label: 'Posts', count: totalOf(posts.data) },
          { id: 'analytics', label: 'Analytics' },
          { id: 'mentions', label: 'Mentions' },
          { id: 'automations', label: 'Automations' },
          { id: 'settings', label: 'Settings' },
          { id: 'accounts', label: 'Accounts', count: accounts?.length || null },
        ]}
      />
      {/* the calendar and the list read their own posts: they do not wait for the accounts */}
      {tab === 'calendar' && <Calendar onOpen={(p) => setOpen(p.id)} onNew={(day) => write({ day })} />}
      {tab === 'posts' && <PostList onOpen={(p) => setOpen(p.id)} onNew={() => write()} onChanged={() => posts.reload(true)} />}
      {tab !== 'calendar' && tab !== 'posts' && (
        <Load state={state} skeleton={WAITING[tab]}>
          {() => (
            <>
              {tab === 'compose' && (
                <Compose
                  key={draft?.post?.id || draft?.day || 'new'}
                  accounts={accounts}
                  platforms={platforms}
                  post={draft?.post}
                  day={draft?.day}
                  onConnect={() => setTab('accounts')}
                  onDone={(p) => {
                    setDraft(null);
                    posts.reload(true);
                    setTab('posts');
                    if (p?.id) setOpen(p.id);
                  }}
                />
              )}
              {tab === 'analytics' && <Analytics onConnect={() => setTab('accounts')} />}
              {tab === 'mentions' && <Mentions />}
              {tab === 'automations' && <Automations accounts={accounts} />}
              {tab === 'settings' && <SocialSettings accounts={accounts} />}
              {tab === 'accounts' && <Accounts accounts={accounts} platforms={platforms} onChanged={() => state.reload(true)} />}
            </>
          )}
        </Load>
      )}
    </Page>
  );
}
