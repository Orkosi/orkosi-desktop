/**
 * The Overview's notices (a paused site, a payment overdue) and its header's status and site doors, drawn from what
 * r2-home-notices.js says of GET …/insights and GET /billing/subscription. Nothing is drawn while neither holds.
 */
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Icon, Out, useLoad } from '../../kit.jsx';
import { headerStatus, paymentOverdueNotice, sitePausedNotice, siteUrls } from './r2-home-notices.js';

/** The insights of the product, read once a minute by the overview's parts that need them. */
export const useInsights = (base) => useLoad(() => api.get(`${base}/insights`, { range: '30d' }), [base], { skip: !base, every: 60000 });

function Notice({ notice, testId }) {
  const { go } = useOrkosi();
  if (!notice) return null;
  return (
    <div className="hm-note is-bad" role="alert" data-testid={testId}>
      <strong>{notice.title}</strong>
      <p>{notice.body}</p>
      {notice.action && (
        <button type="button" className="btn btn-sm hm-start" onClick={() => go(notice.action.page)}>
          {notice.action.label}
        </button>
      )}
    </div>
  );
}

/** A paused site and a late payment, said first on the page the person lands on. */
export function Notices({ insights }) {
  const sub = useLoad(() => api.get('/billing/subscription'), []);
  const site = sitePausedNotice(itemOf(insights.data)?.environments?.production?.paused);
  const overdue = paymentOverdueNotice(itemOf(sub.data));
  if (!site && !overdue) return null;
  return (
    <div className="ok-stack" data-testid="r2-home-notices">
      <Notice notice={site} testId="r2-site-paused" />
      <Notice notice={overdue} testId="r2-payment-overdue" />
    </div>
  );
}

/** The header's status word: Active, Setting up, Paused… as the server says it. */
export function StatusWord({ insights }) {
  const status = headerStatus(itemOf(insights.data));
  if (!status) return null;
  return (
    <Badge tone={status.tone} status={status.status}>
      {status.word}
    </Badge>
  );
}

/** The live site and its Development copy, one click away; a site without an address is a door that says why. */
export function SiteDoors({ insights, fallback }) {
  const urls = siteUrls(itemOf(insights.data));
  const live = urls.live || fallback;
  return (
    <>
      {/^https?:/.test(live || '') && <Out href={live}>See the site</Out>}
      {/^https?:/.test(urls.test || '') ? (
        <Out href={urls.test}>See the test site</Out>
      ) : (
        insights.data && (
          <button type="button" className="btn btn-sm" disabled title="Your Development copy has no address yet" data-testid="r2-test-site">
            <Icon name="flask-conical" size={13} /> Test site
          </button>
        )
      )}
    </>
  );
}
