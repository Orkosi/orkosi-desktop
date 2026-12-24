/**
 * The Traffic & growth widget of Home › Widgets, as the website's dashboard/TrafficSection and GrowthRevenueSection:
 * the visitors and pageviews of the last seven days with their line per day and the pages seen most, and the
 * sign-ups and active users of the last thirty days (GET …/insights/users). A visit nobody counted is said so, and
 * a product that reports no users is told how to; never a 0 nobody measured.
 */
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Chart, Empty, Panel, Rows, Skeleton, fmt, useLoad } from '../../kit.jsx';
import { pageOf } from './_words.js';
import { growthFacts, trafficEmptyWords, trafficFacts } from './r2-home-model.js';
import { Tiles } from './r2-home-widgets.jsx';

/** The seven days of visits: two figures, the line and the pages. */
function Traffic({ data }) {
  const { go } = useOrkosi();
  const facts = trafficFacts(data);
  if (facts.counting !== 'counting') {
    const words = trafficEmptyWords(data);
    return (
      <Empty
        icon="globe"
        title={words.title}
        action={
          <button type="button" className="btn btn-sm" onClick={() => go(pageOf(words.section) || 'integrations')}>
            {words.cta}
          </button>
        }
      >
        {words.hint}
      </Empty>
    );
  }
  return (
    <div className="ok-stack" data-testid="r2-traffic">
      <Tiles
        items={[
          { label: 'Visitors · 7 days', value: fmt.num(facts.visitors7d), page: 'analytics-visitors' },
          { label: 'Pageviews · 7 days', value: fmt.num(facts.pageviews7d), page: 'analytics-visitors' },
        ]}
      />
      <Chart
        label="Visitors and pageviews per day, last 7 days"
        height={140}
        series={[
          { label: 'Visitors', points: facts.daily.map((d) => ({ x: d.day, y: d.visitors })) },
          { label: 'Pageviews', points: facts.daily.map((d) => ({ x: d.day, y: d.pageviews })) },
        ]}
      />
      {facts.topPages.length > 0 && (
        <Rows items={facts.topPages.slice(0, 5).map((p) => ({ id: p.path, title: p.path, right: `${fmt.num(p.views)} views` }))} />
      )}
    </div>
  );
}

/** The thirty days of sign-ups and the users active, read from the product's own users. */
function Growth({ base, data }) {
  const { go } = useOrkosi();
  const users = useLoad(() => api.get(`${base}/insights/users`, { range: '30d', limit: 1 }), [base]);
  const growth = growthFacts(data, itemOf(users.data));
  if (users.loading && !users.data) return <Skeleton height={72} />;
  if (growth.reporting === null) {
    return (
      <p className="muted r2-small" data-testid="r2-growth">
        The sign-ups could not be read just now.{' '}
        <button type="button" className="hm-link" onClick={() => users.reload(true)}>
          Try again
        </button>
      </p>
    );
  }
  if (!growth.reporting) {
    return (
      <Empty
        icon="user-plus"
        title="Your product is not reporting sign-ups yet"
        action={
          <button type="button" className="btn btn-sm" onClick={() => go('tasks', { new: true })}>
            Ask for it as a task
          </button>
        }
      >
        Sign-ups and active users appear here once your product sends them. Ask for it as a task and the metrics hook is added to your
        product.
      </Empty>
    );
  }
  return (
    <div data-testid="r2-growth">
      <Tiles
        items={[
          { label: 'Sign-ups · last 30 days', value: fmt.num(growth.signups30d), page: 'analytics-users' },
          { label: 'Active users · last 30 days', value: fmt.num(growth.activeUsers), page: 'analytics-users' },
        ]}
      />
    </div>
  );
}

/** @param {{ base: string, data: object }} props data = GET …/insights of the page */
export function TrafficGrowth({ base, data }) {
  return (
    <Panel title="Traffic & growth" hint="Visitors and pageviews of 7 days, sign-ups and users of 30">
      <div className="ok-stack">
        <Traffic data={data} />
        <Growth base={base} data={data} />
      </div>
    </Panel>
  );
}
