/**
 * social.jsx: Social. Writing posts for the connected accounts, the month they go out in, what they did, who talks
 * about the business, what happens by itself, and the accounts.
 * Routes (`/marketing/social`): GET /accounts, /platforms, /accounts/connect/:platform (the network's own page, opened
 * in the browser), POST /accounts/credentials, /accounts/:id/refresh, /pause and /resume, DELETE /accounts/:id; the
 * sections name their own (`_social-*.jsx`).
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Icon, Load, Page, Tabs, useLoad } from '../../kit.jsx';
import { Compose, SOCIAL } from './_social-compose.jsx';
import { SocialAccounts } from './_social-accounts.jsx';
import { AutopilotStrip } from './_social-autopilot.jsx';
import { Calendar, PostList } from './_social-posts.jsx';
import { PostPage } from './_social-post.jsx';
import { Analytics, Mentions } from './_social-numbers.jsx';
import { Automations, SocialSettings } from './_social-settings.jsx';

export default function Social() {
  const { product, params } = useOrkosi();
  const [tab, setTab] = useState(params?.tab || 'posts');
  const [open, setOpen] = useState(params?.post || null);
  const [draft, setDraft] = useState(null); // the post being changed, or what a new one starts with
  const state = useLoad(
    () => Promise.all([api.get(`${SOCIAL}/accounts`, { product_slug: product.slug }), api.get(`${SOCIAL}/platforms`)]),
    [product.slug],
  );
  const [accounts, platforms] = (state.data || [null, null]).map((b) => listOf(b));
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
        onChange={(id) => {
          setTab(id);
          setDraft(null);
        }}
        items={[
          { id: 'compose', label: 'Compose' },
          { id: 'calendar', label: 'Calendar' },
          { id: 'posts', label: 'Posts' },
          { id: 'analytics', label: 'Analytics' },
          { id: 'mentions', label: 'Mentions' },
          { id: 'automations', label: 'Automations' },
          { id: 'settings', label: 'Settings' },
          { id: 'accounts', label: 'Accounts', count: accounts?.length || null },
        ]}
      />
      <Load state={state}>
        {() => (
          <>
            {['compose', 'calendar', 'posts', 'automations'].includes(tab) && (
              <AutopilotStrip onOpenPosts={() => setTab('posts')} onConnect={() => setTab('accounts')} />
            )}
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
                  setTab('posts');
                  if (p?.id) setOpen(p.id);
                }}
              />
            )}
            {tab === 'calendar' && <Calendar onOpen={(p) => setOpen(p.id)} onNew={(day) => write({ day })} />}
            {tab === 'posts' && <PostList onOpen={(p) => setOpen(p.id)} onNew={() => write()} />}
            {tab === 'analytics' && <Analytics onConnect={() => setTab('accounts')} />}
            {tab === 'mentions' && <Mentions />}
            {tab === 'automations' && <Automations accounts={accounts} />}
            {tab === 'settings' && <SocialSettings accounts={accounts} />}
            {tab === 'accounts' && <SocialAccounts onChanged={() => state.reload(true)} />}
          </>
        )}
      </Load>
    </Page>
  );
}
