/**
 * Settings › Activity — everything that happened on the product, or in the whole workspace, newest first.
 *
 *   GET /api/customer-apps/:appId/activity    one product     ?kind&days&limit&offset
 *   GET /api/activity-feed                    the workspace   → { data: [{ id, kind, action, actor, title, details, created_at }], meta: { has_more } }
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Empty, Icon, Load, Page, Panel, SearchBox, Skeleton, Tabs } from '../../kit.jsx';
import { DAYS, KINDS, iconOf, placeOf, sentenceOf } from './_activity.js';
import { More, Pick, WithApp, useApp, useCredits, useParts } from './_parts.jsx';
import { whoOf } from './r2-acct-account.js';
import { Timeline } from './r2-acct-account.jsx';

const PART = 40;

export default function Activity() {
  const { product } = useOrkosi();
  const [whose, setWhose] = useState('product');
  const app = useApp();
  return (
    <Page
      hint={
        whose === 'product'
          ? `Everything that happened on ${product.name}, newest first.`
          : 'Everything that happened in your workspace, newest first.'
      }
    >
      <Tabs
        label="Whose activity"
        value={whose}
        onChange={setWhose}
        items={[
          { id: 'product', label: product.name },
          { id: 'all', label: 'Whole workspace' },
        ]}
      />
      {whose === 'all' ? (
        <Feed key="all" path="/activity-feed" />
      ) : (
        <WithApp app={app} none="What happens on this product shows here once Orkosi hosts it. The whole workspace has its own list.">
          <Feed key="product" path={`${app.base}/activity`} />
        </WithApp>
      )}
    </Page>
  );
}

function Feed({ path }) {
  const { me, go } = useOrkosi();
  const credits = useCredits();
  const [kind, setKind] = useState('');
  const [days, setDays] = useState('30');
  const [find, setFind] = useState('');
  const list = useParts(
    async (from) => {
      const offset = from || 0;
      const body = await api.get(path, { limit: PART, offset, days, kind: kind || undefined });
      const rows = listOf(body);
      return { rows, next: (body?.meta?.has_more ?? body?.page?.has_more) ? offset + rows.length : null };
    },
    [path, kind, days],
    { every: 30000 },
  );
  const said = list.rows.map((row) => ({ row, words: sentenceOf(row, me?.id, credits) })).filter((line) => line.words);
  const shown = said.filter((line) => line.words.toLowerCase().includes(find.trim().toLowerCase()));
  return (
    <>
      <div className="ac-bar">
        <SearchBox value={find} onChange={setFind} placeholder="Search activity" />
        <Pick label="Activity type" value={kind} options={KINDS} onChange={setKind} />
        <Pick label="Date range" value={days} options={DAYS} onChange={setDays} />
        <button type="button" className="btn btn-sm" onClick={list.reload}>
          <Icon name="refresh-cw" /> Refresh
        </button>
        {(find || kind || days !== '30') && (
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() => {
              setFind('');
              setKind('');
              setDays('30');
            }}
          >
            Clear filters
          </button>
        )}
      </div>
      <Panel label="Activity" flush>
        <Load state={list.state} skeleton={<Skeleton rows={6} />}>
          {() =>
            shown.length ? (
              <Timeline
                label="Activity, newest first"
                items={shown.map(({ row, words }) => {
                  const place = placeOf(row);
                  return {
                    id: row.id,
                    ...iconOf(row),
                    words,
                    who: whoOf(row, me?.id),
                    row,
                    onOpen: place ? () => go(...place) : undefined,
                  };
                })}
              />
            ) : (
              <Empty icon="activity" title={find || kind ? 'Nothing matches' : 'Nothing happened in this period'}>
                {find || kind
                  ? 'Try other words, another type or a longer period.'
                  : 'Tasks, deploys, credits and team changes show here as they happen.'}
              </Empty>
            )
          }
        </Load>
        <More list={list} label="Load older activity" />
      </Panel>
    </>
  );
}
