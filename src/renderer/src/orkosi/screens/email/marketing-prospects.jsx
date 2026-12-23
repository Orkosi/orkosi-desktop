/**
 * E-mail › Prospects: companies and people with a reason to hear from the product: who to look for, the ones found,
 * the e-mails written for them (each approved by a person), what is done by hand, lists, mailboxes and who is never
 * written to. One file for each of the eight views: _prospects-*.jsx.
 * Route here: GET /marketing/outbound/overview.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Empty, Load, Page, Stats, Tabs, fmt, useLoad } from '../../kit.jsx';
import { pipelineTiles } from './_prospect-words.js';
import People from './_prospects-people.jsx';
import Profiles from './_prospects-profiles.jsx';
import Sequences from './_prospects-sequences.jsx';
import Emails from './_prospects-emails.jsx';
import ByHand from './_prospects-byhand.jsx';
import Lists from './_prospects-lists.jsx';
import { Blocked, Mailboxes } from './_prospects-mailboxes.jsx';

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
  return (
    <Page>
      <Load
        state={overview}
        isEmpty={(body) => body?.off}
        empty={
          <Empty icon="user-search" title="Prospecting is switched off">
            It is not open for this workspace yet.
          </Empty>
        }
      >
        {(body) => {
          const facts = itemOf(body) || {};
          const waiting = Number(facts.stats?.awaiting_approval || 0);
          const { Screen } = VIEWS.find((v) => v.id === view) || VIEWS[0];
          return (
            <>
              <Stats items={pipelineTiles(facts.stats).map((tile) => ({ ...tile, value: fmt.num(tile.value) }))} />
              <Tabs
                items={VIEWS.map((v) => ({ id: v.id, label: v.label, count: v.id === 'emails' && waiting ? waiting : null }))}
                value={view}
                onChange={setView}
                label="Views of Prospects"
              />
              <Screen key={product?.slug} slug={product?.slug} overview={facts} changed={() => overview.reload(true)} show={setView} />
            </>
          );
        }}
      </Load>
    </Page>
  );
}
