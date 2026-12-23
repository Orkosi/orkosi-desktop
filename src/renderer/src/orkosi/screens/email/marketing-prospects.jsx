/**
 * E-mail › Prospects: companies and people with a reason to hear from the product: who to look for, the ones found,
 * the e-mails written for them (each approved by a person), what is done by hand, lists, mailboxes and who is never
 * written to. One file for each of the eight views: _prospects-*.jsx.
 * Route here: GET /marketing/outbound/overview. Its figures are the whole workspace's (the server's stats ignore the
 * product). When that read fails the views stay usable: only the tiles say so and offer the retry.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Empty, Icon, Page, Skeleton, Stats, Tabs, fmt, useLoad } from '../../kit.jsx';
import { pipelineTiles } from './_prospect-words.js';
import People from './_prospects-people.jsx';
import Profiles from './_prospects-profiles.jsx';
import Sequences from './_prospects-sequences.jsx';
import Emails from './_prospects-emails.jsx';
import ByHand from './_prospects-byhand.jsx';
import Lists from './_prospects-lists.jsx';
import { Blocked, Mailboxes } from './_prospects-mailboxes.jsx';
import './r2-send.css';

const VIEWS = [
  { id: 'people', label: 'Prospects', Screen: People },
  { id: 'profiles', label: 'Who to look for', Screen: Profiles },
  { id: 'sequences', label: 'Sequences', Screen: Sequences },
  { id: 'emails', label: 'E-mails', Screen: Emails },
  { id: 'byhand', label: 'To do by hand', Screen: ByHand },
  { id: 'lists', label: 'Lists', Screen: Lists },
  { id: 'mailboxes', label: 'Mailboxes', Screen: Mailboxes },
  { id: 'blocked', label: 'Do not contact', Screen: Blocked },
];

export default function Prospects() {
  const { product, params } = useOrkosi();
  const [view, setView] = useState(params.view || 'people');
  const overview = useLoad(
    () =>
      api.get('/marketing/outbound/overview', { days: 30, product_slug: product?.slug }).catch((err) => {
        if (err.code === 'FEATURE_OFF') return { off: true };
        throw err;
      }),
    [product?.slug],
  );
  if (overview.data?.off)
    return (
      <Page>
        <Empty icon="user-search" title="Prospecting is switched off">
          It is not open for this workspace yet.
        </Empty>
      </Page>
    );
  const facts = itemOf(overview.data) || {};
  const waiting = Number(facts.stats?.awaiting_approval || 0);
  const { Screen } = VIEWS.find((v) => v.id === view) || VIEWS[0];
  return (
    <Page>
      <Tiles state={overview} stats={facts.stats} />
      <Tabs
        items={VIEWS.map((v) => ({ id: v.id, label: v.label, count: v.id === 'emails' && waiting ? waiting : null }))}
        value={view}
        onChange={setView}
        label="Views of Prospects"
      />
      <Screen key={product?.slug} slug={product?.slug} overview={facts} changed={() => overview.reload(true)} show={setView} />
    </Page>
  );
}

/** The four figures of the pipeline: their skeleton while they are read, a quiet line with the retry when refused. */
function Tiles({ state, stats }) {
  if (state.error)
    return (
      <div className="r2-tiles-failed" role="alert">
        <Icon name="circle-alert" />
        <span>
          The figures could not be read. {state.error.message ? `${String(state.error.message).replace(/\.?\s*$/, '.')} ` : ''}The views
          below still work.
        </span>
        <button type="button" className="btn btn-sm" onClick={() => state.reload()}>
          <Icon name="rotate-cw" /> Try again
        </button>
      </div>
    );
  if (state.data === undefined) return <Skeleton tiles={4} />;
  return <Stats items={pipelineTiles(stats).map((tile) => ({ ...tile, value: fmt.num(tile.value) }))} />;
}
