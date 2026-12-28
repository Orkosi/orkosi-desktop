const date = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
export const routes = {
  'GET /marketing/ads/explorer': ({ query }) => {
    if (query.unassigned) {
      const ids = ['51', '52'];
      return {
        can_unassign: true,
        warnings: [],
        accounts: [],
        ads: [],
        sets: [],
        tests: [],
        creatives: [],
        icps: [],
        campaigns: ids.map((id, i) => ({ id, name: ['Autumn', 'Winter'][i], currency: 'EUR' })),
        rows: ids.map((campaign_id, i) => ({
          level: 'campaign',
          date: date(1),
          campaign_id,
          currency: 'EUR',
          spend_cents: [30000, 45000][i],
        })),
        hydration: {
          eligible: 2,
          covered: 0,
          failed: 1,
          deferred: 0,
          campaigns: ids.map((campaign_id, i) => ({ campaign_id, status: i ? 'failed' : 'unavailable', spend_days: 1, covered_days: 0 })),
        },
      };
    }
    const blank = query.product === 'quay-books';
    const rows = [];
    if (!blank) {
      for (let n = 0; n < 31; n++) {
        if (n === 6 || n === 13) continue;
        const base = {
          date: date(n),
          campaign_id: '123',
          currency: 'EUR',
          spend_cents: n === 4 ? 0 : 1000 + ((n * 13) % 17) * 100,
          impressions: 1000,
          clicks: 35,
          actions: { lead: 2, purchase: 1 },
          revenue_cents: 5000,
          conversions: 1,
        };
        rows.push(
          { ...base, level: 'campaign' },
          { ...base, level: 'ad_set', set_id: 'set' },
          { ...base, level: 'ad', ad_id: 'blue', set_id: 'set' },
        );
      }
      rows.push({
        date: date(1),
        level: 'campaign',
        campaign_id: 'import',
        currency: 'EUR',
        spend_cents: 4321,
        impressions: 150,
        clicks: 1,
        actions: { lead: 1, purchase: 0 },
        conversions: 0,
        revenue_cents: 0,
      });
      if (query.product === 'harbor-cafe')
        rows.push(
          { level: 'event', source: 'paid', date: date(1), campaign_id: '123', set_id: 'set', ad_id: 'blue', signups: 8, payers: 2 },
          { level: 'event', source: 'organic', date: date(1), signups: 7, payers: 3 },
        );
    }
    return {
      can_unassign: true,
      hydration: {
        eligible: 2,
        covered: 1,
        failed: 0,
        deferred: 1,
        campaigns: blank
          ? []
          : [
              { campaign_id: '123', status: 'cached', spend_days: 28, covered_days: 28 },
              { campaign_id: 'import', status: 'deferred', spend_days: 1, covered_days: 0 },
            ],
      },
      warnings: query.live_campaign === '123' ? ['Live Meta overlay for Spring brunch.'] : [],
      rows,
      accounts: [{ id: 'one', provider: 'Meta', name: 'Harbor Ads', currency: 'EUR' }],
      campaigns: blank
        ? []
        : [
            { id: '123', provider: 'meta', name: 'Spring brunch', account_id: 'one', currency: 'EUR' },
            { id: 'import', name: 'Imported campaign', account_id: 'one', currency: 'EUR' },
          ],
      creatives: blank
        ? []
        : [
            { id: 'poster', name: 'Coffee on the pier', source: 'imported', status: 'active' },
            { id: 'idle', name: 'Summer menu', status: 'draft' },
          ],
      ads: [{ id: 'blue', campaign_id: '123', set_id: 'set', creative_id: 'poster' }],
      sets: [{ id: 'set', campaign_id: '123', icp_id: 'walkers' }],
      icps: blank ? [] : [{ id: 'walkers', name: 'Weekend walkers' }],
      tests: blank
        ? []
        : [
            {
              id: 'copy',
              name: 'Brunch headlines',
              variants: [
                { id: 'a', name: 'Early birds', ad_id: 'blue', visitors: 100, conversions: 6 },
                { id: 'b', name: 'Lazy Sundays', visitors: 50, conversions: 2 },
              ],
            },
          ],
    };
  },
};
