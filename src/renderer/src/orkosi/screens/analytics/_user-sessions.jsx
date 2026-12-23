/**
 * _user-sessions.jsx — one user's visits, point by point: when each began, how long it lasted, where it came from,
 * on what device, and every page in order.
 *
 *   GET /api/customer-apps/:appId/insights/users/:externalId/sessions?range=
 */
import { api, itemOf, seg } from '../../api.js';
import { Empty, Facts, Load, Page, Panel, fmt, useLoad } from '../../kit.jsx';
import { RangeSelect } from './_parts.jsx';
import { countryName, planOf, plural, rangeWords, sourceWords, userName } from './_words.js';

const clock = (at) => new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const lasted = (s) => {
  const minutes = Math.round((Date.parse(s.ended_at) - Date.parse(s.started_at)) / 60000);
  return minutes >= 1 ? plural(minutes, 'minute') : 'Under a minute';
};

/** The pages of a visit in order, each with the hour it was opened. */
export const Trail = ({ points }) => (
  <ol className="an-trail" aria-label="Pages in order">
    {points.map((p, n) => (
      <li key={`${p.at}${n}`}>
        <span className="muted">{clock(p.at)}</span>
        <span className="mono">{p.path || '/'}</span>
        <span className="muted">{p.words}</span>
      </li>
    ))}
  </ol>
);

export function UserSessions({ base, user, range, onRange, onBack }) {
  const sessions = useLoad(
    () => api.get(`${base}/users/${seg(user.external_user_id)}/sessions`, { range }),
    [base, user.external_user_id, range],
  );
  const plan = planOf(user);
  return (
    <Page
      title={userName(user)}
      hint="Sessions, point by point"
      back={{ label: 'All users', onClick: onBack }}
      actions={<RangeSelect value={range} onChange={onRange} />}
    >
      <Panel>
        <Facts
          items={[
            ['Email', user.email],
            ['Country', countryName(user.country) || 'Unknown'],
            ['First seen', fmt.time(user.first_seen_at)],
            ['Last seen', fmt.time(user.last_seen_at)],
            ['Sessions', fmt.num(user.sessions_count || 0)],
            ['Plan', plan && `${plan.name} (${plan.words.toLowerCase()})`],
            ['Signup source', sourceWords(user.signup_source)],
          ]}
        />
      </Panel>
      <Load
        state={sessions}
        isEmpty={(body) => !itemOf(body).sessions?.length}
        empty={
          <Panel>
            <Empty icon="clock" title="No sessions in this period">
              Nothing in the {rangeWords(range)}. Pick a longer period above.
            </Empty>
          </Panel>
        }
      >
        {(body) =>
          itemOf(body).sessions.map((s, n) => (
            <Panel
              key={s.session_hash || n}
              title={fmt.time(s.started_at)}
              hint={[
                lasted(s),
                `came from ${sourceWords(s.utm_source || s.referrer)}`,
                s.device_label || 'Unknown device',
                countryName(s.country) || 'Country unknown',
                Number(s.events) > 0 && plural(s.events, 'event'),
              ]
                .filter(Boolean)
                .join(', ')}
            >
              {s.pages?.length ? <Trail points={s.pages} /> : <p className="ok-none muted">No page was recorded in this visit.</p>}
            </Panel>
          ))
        }
      </Load>
    </Page>
  );
}
