import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Copy, Facts, Load, Page, Panel, Table, fmt, useLoad } from '../../kit.jsx';

export default function Referral() {
  const { origin } = useOrkosi();
  const state = useLoad(() => api.get('/referrals/summary').then(itemOf), []);
  return (
    <Page narrow>
      <Load state={state}>
        {({ program, code, stats, referrals }) => {
          const key = String(code ?? '')
            .trim()
            .toUpperCase();
          const url = /^REF-[0-9A-F]{8}$/.test(key) ? origin + '/register?ref=' + encodeURIComponent(key) : null;
          return (
            <>
              <Panel title="Invite someone">
                {program?.enabled && url ? (
                  <div className="ok-stack">
                    <p>
                      When someone joins and qualifies, they receive {program.friend_credits} credits and you receive{' '}
                      {program.referrer_credits}.
                    </p>
                    <div className="row">
                      <input aria-label="Referral link" className="input" readOnly value={url} />
                      <Copy text={url} label="Copy link" />
                    </div>
                  </div>
                ) : (
                  <p className="muted">Invitations are currently unavailable.</p>
                )}
              </Panel>
              <Panel title="Your rewards">
                <Facts
                  items={[
                    ['Joined', stats.joined],
                    ['Awaiting confirmation', stats.pending],
                    ['Confirmed', stats.confirmed],
                    ['Credits earned', stats.credits_earned],
                    ['Rewarded this month', stats.rewarded_this_month],
                    ['Monthly limit', program?.monthly_reward_cap],
                  ]}
                />
              </Panel>
              <Panel title="Recent invitations">
                <Table
                  rows={referrals}
                  empty="Nobody has joined through your link yet."
                  cols={[
                    { key: 'friend', label: 'Friend' },
                    { key: 'joined_at', label: 'Joined', render: (r) => fmt.date(r.joined_at) },
                    { key: 'status', label: 'Status', render: (r) => fmt.words(r.status) },
                    { key: 'credits_awarded', label: 'Credits', align: 'right' },
                  ]}
                />
              </Panel>
            </>
          );
        }}
      </Load>
    </Page>
  );
}
