/**
 * Settings › Referral: the person's link, what it gives a friend and them, and who joined through it. Every number
 * of the programme is the server's; while it is paused the link still works and the screen says so.
 * Route: GET /referrals/summary.
 */
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Copy, Empty, Load, Out, Page, Panel, Rows, Stats, fmt, useLoad } from '../../kit.jsx';
import { count, credits } from './_parts.jsx';

/** What is on offer now, or nothing while rewards are paused. */
function offerOf(p) {
  const friend = Math.max(0, Number(p?.friend_credits) || 0);
  const you = Math.max(0, Number(p?.referrer_credits) || 0);
  return p?.enabled === true && (friend || you) ? { friend, you, cap: Number(p.monthly_reward_cap) || 0 } : null;
}

function headline(o) {
  if (!o) return 'Invite a friend';
  if (o.friend === o.you) return `Invite a friend. You each get ${credits(o.friend)}.`;
  if (o.friend && o.you) return `Give ${credits(o.friend)}, get ${credits(o.you)}.`;
  return o.you ? `Invite a friend and get ${credits(o.you)}.` : `Give a friend ${credits(o.friend)}.`;
}

function lead(o) {
  if (!o)
    return 'Rewards are paused at the moment. Your link still works, and friends who join through it are welcome, but nobody is credited while the programme is paused.';
  const friend = o.friend ? `their balance gets ${credits(o.friend)}` : '';
  const you = o.you ? `${friend ? 'yours' : 'your balance'} gets ${credits(o.you)}` : '';
  return `Send your link to someone who would build with Orkosi. When they create an account through it and confirm their e-mail, ${[friend, you].filter(Boolean).join(' and ')}.`;
}

function stateOf(row) {
  const got = Number(row.credits_awarded) || 0;
  if (row.status === 'rewarded') return [got > 0 ? `+${credits(got)}` : 'Joined', 'ok', 'Confirmed their e-mail'];
  if (row.status === 'pending') return ['Waiting', 'warn', 'Has not confirmed their e-mail yet'];
  if (row.status === 'capped') return ['Joined', 'muted', "Joined after this month's limit was reached"];
  return ['Not eligible', 'muted', 'This person already had an account'];
}

function shares(link, offer) {
  const message = `I build and run my product with Orkosi.${offer?.friend ? ` Join through my link and you get ${count(offer.friend)} extra credits.` : ''}`;
  const text = encodeURIComponent(`${message} ${link}`);
  const url = encodeURIComponent(link);
  return [
    ['WhatsApp', `https://wa.me/?text=${text}`],
    ['X', `https://x.com/intent/post?text=${encodeURIComponent(message)}&url=${url}`],
    ['LinkedIn', `https://www.linkedin.com/sharing/share-offsite/?url=${url}`],
  ];
}

export default function Referral() {
  const { origin } = useOrkosi();
  const state = useLoad(() => api.get('/referrals/summary'), []);
  return (
    <Page narrow>
      <Load state={state}>
        {(body) => {
          const data = itemOf(body) || {};
          const stats = data.stats || {};
          const offer = offerOf(data.program);
          const link = data.code ? `${origin}/register?ref=${encodeURIComponent(data.code)}` : '';
          return (
            <>
              <Panel title={headline(offer)} hint={lead(offer)}>
                <div className="ok-stack">
                  <div className="st-secret">
                    <code>{link}</code>
                    <Copy text={link} label="Copy link" />
                  </div>
                  <div className="row">
                    <span className="muted">Or share it on</span>
                    {shares(link, offer).map(([name, href]) => (
                      <Out key={name} href={href}>
                        {name}
                      </Out>
                    ))}
                  </div>
                  <p className="muted">
                    Your code is {data.code}.
                    {offer?.cap
                      ? ` You are credited for up to ${count(offer.cap)} friends each month; ${count(stats.rewarded_this_month)} so far this month.`
                      : ''}
                  </p>
                </div>
              </Panel>
              <Stats
                items={[
                  { label: 'Friends joined', value: count(stats.joined) },
                  { label: 'Waiting to confirm', value: count(stats.pending) },
                  { label: 'Credits earned', value: count(stats.credits_earned) },
                ]}
              />
              <Panel flush title="Friends who joined">
                {data.referrals?.length ? (
                  <Rows
                    items={data.referrals.map((r) => {
                      const [words, tone, note] = stateOf(r);
                      return {
                        id: r.id,
                        title: r.friend || 'A friend',
                        sub: `${fmt.date(r.joined_at) ? `Joined ${fmt.date(r.joined_at)}. ` : ''}${note}.`,
                        right: <Badge tone={tone}>{words}</Badge>,
                      };
                    })}
                  />
                ) : (
                  <Empty icon="users" title="Nobody has joined through your link yet">
                    Each friend shows up here the moment they sign up, and again when their credits land.
                  </Empty>
                )}
              </Panel>
            </>
          );
        }}
      </Load>
    </Page>
  );
}
