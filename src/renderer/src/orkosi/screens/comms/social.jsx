/**
 * social.jsx: Social. Writing posts for the connected accounts, the month they go out in, the series that make
 * pieces on a schedule, what they did, who talks about the business, what happens by itself, and the accounts.
 * Routes (`/marketing/social`): GET /accounts and /platforms for what every tab needs, GET /posts for the count; the
 * sections name their own (`_social-*.jsx`).
 */
import { useState } from 'react';
import { api, listOf, totalOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Icon, Load, Page, Skeleton, Tabs, useLoad, useTab } from '../../kit.jsx';
import { Compose, SOCIAL } from './_social-compose.jsx';
import { SocialAccounts } from './_social-accounts.jsx';
import { AutopilotStrip } from './_social-autopilot.jsx';
import { Calendar, PostList } from './_social-posts.jsx';
import { PostPage } from './_social-post.jsx';
import { Analytics, Mentions } from './_social-numbers.jsx';
import { Automations, SocialSettings } from './_social-settings.jsx';
import { Series } from './_social-series.jsx';

const TABS = ['compose', 'calendar', 'posts', 'series', 'analytics', 'mentions', 'automations', 'settings', 'accounts'];
/** The tabs that plan what goes out: the autopilot's strip stands over them. */
const PLANNING = ['compose', 'calendar', 'posts', 'automations'];
/** What each tab looks like while the accounts are read: the shape of what is coming, not one spinner for all. */
const WAITING = {
  compose: <Skeleton lines={6} />,
  analytics: <Skeleton tiles={4} />,
  mentions: <Skeleton rows={4} cols={3} />,
  automations: <Skeleton card />,
  settings: <Skeleton card />,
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
          { id: 'series', label: 'Series' },
          { id: 'analytics', label: 'Analytics' },
          { id: 'mentions', label: 'Mentions' },
          { id: 'automations', label: 'Automations' },
          { id: 'settings', label: 'Settings' },
          { id: 'accounts', label: 'Accounts', count: accounts?.length || null },
        ]}
      />
      {PLANNING.includes(tab) && <AutopilotStrip onOpenPosts={() => setTab('posts')} onConnect={() => setTab('accounts')} />}
      {/* the calendar, the list and the accounts read what they show themselves: they do not wait for this page's read */}
      {tab === 'calendar' && <Calendar onOpen={(p) => setOpen(p.id)} onNew={(day) => write({ day })} />}
      {tab === 'posts' && <PostList onOpen={(p) => setOpen(p.id)} onNew={() => write()} onChanged={() => posts.reload(true)} />}
      {tab === 'accounts' && <SocialAccounts onChanged={() => state.reload(true)} />}
      {tab === 'series' && <Series onChanged={() => posts.reload(true)} onConnect={() => setTab('accounts')} />}
      {tab !== 'calendar' && tab !== 'posts' && tab !== 'accounts' && tab !== 'series' && (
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
                  onSettings={() => setTab('settings')}
                  onDone={(p) => {
                    setDraft(null);
                    posts.reload(true);
                    setTab('posts');
                    if (p?.id) setOpen(p.id);
                  }}
                />
              )}
              {tab === 'analytics' && <Analytics accounts={accounts} onConnect={() => setTab('accounts')} />}
              {tab === 'mentions' && <Mentions />}
              {tab === 'automations' && <Automations accounts={accounts} />}
              {tab === 'settings' && <SocialSettings accounts={accounts} />}
            </>
          )}
        </Load>
      )}
    </Page>
  );
}
