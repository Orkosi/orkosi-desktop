/**
 * _deliveries.jsx — the delivery log of a webhook: what was sent, what came back, and sending it again.
 * Routes: GET /settings/webhooks/:id/deliveries, GET …/deliveries/:did, POST …/deliveries/:did/redeliver,
 * POST …/deliveries/redeliver-failed.
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg, totalOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Facts, Load, Modal, Panel, Table, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Pager, Pick, plural } from './_parts.jsx';
import { RESULT, durationWords, outcomeWords, prettyBody, whenWords } from './_webhooks.js';

const PAGE = 25;
const Result = ({ of }) => {
  const [words, tone] = RESULT[of] || [fmt.words(of), 'muted'];
  return <Badge tone={tone}>{words}</Badge>;
};

const COLS = [
  { key: 'when', label: 'When', render: (d) => fmt.time(d.created_at) },
  {
    key: 'event',
    label: 'Event',
    render: (d) => `${d.event}${d.source === 'test' ? ' (test)' : d.source && d.source !== 'event' ? ' (sent again)' : ''}`,
  },
  { key: 'result', label: 'Result', render: (d) => <Result of={d.result} /> },
  { key: 'answer', label: 'Answer', render: outcomeWords },
  { key: 'took', label: 'Took', align: 'right', render: (d) => durationWords(d.duration_ms) },
  { key: 'tries', label: 'Tries', align: 'right', render: (d) => `${d.attempts} of ${d.max_attempts}` },
];

export function Deliveries({ endpoint, names, days, onChanged }) {
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [ask, setAsk] = useState({ event: 'all', result: 'all', from: '', to: '' });
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState(null);
  const path = `/settings/webhooks/${seg(endpoint.id)}/deliveries`;
  const state = useLoad(() => {
    const said = Object.fromEntries(Object.entries(ask).filter(([, v]) => v && v !== 'all'));
    return api.get(path, { ...said, limit: PAGE, offset: page * PAGE });
  }, [endpoint.id, ask, page]);
  const set = (patch) => {
    setAsk({ ...ask, ...patch });
    setPage(0);
  };
  const changed = () => {
    state.reload(true);
    onChanged();
  };
  const again = async () => {
    const yes = await confirm({
      title: 'Send failed deliveries again?',
      body: `Every failed delivery ${whenWords(ask.from, ask.to)} is queued and sent again within a minute, with the same body and event id as the first time.`,
      yes: 'Send them again',
    });
    const out = yes && itemOf(await run(() => api.post(`${path}/redeliver-failed`, { from: ask.from || null, to: ask.to || null })));
    if (!out) return;
    const more =
      out.queued > 0 && out.queued >= out.limit ? ` That is the most one request queues (${out.limit}): press again for the rest.` : '';
    toast(
      out.queued
        ? `${plural(out.queued, 'delivery is', 'deliveries are')} queued.${more}`
        : 'No failed delivery is waiting to be sent again.',
      'ok',
    );
    changed();
  };
  const active = endpoint.status === 'active';
  return (
    <Panel
      title="Delivery log"
      hint={`Every event sent to this address${days ? `, kept for ${plural(days, 'day')}` : ''}. Open one to see what was sent and what came back.`}
      actions={
        <>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => state.reload()}>
            Refresh
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={!active || busy}
            title={active ? undefined : 'Switch the webhook on first'}
            onClick={again}
          >
            Send the failed ones again
          </button>
        </>
      }
    >
      {asking}
      <div className="row st-filters">
        <Pick
          value={ask.event}
          label="Event"
          options={[['all', 'Any event'], ...names.map((n) => [n, n])]}
          onChange={(event) => set({ event })}
        />
        <Pick
          value={ask.result}
          label="Result"
          options={[['all', 'Any result'], ...Object.entries(RESULT).map(([id, [w]]) => [id, w])]}
          onChange={(result) => set({ result })}
        />
        <label className="row muted">
          From{' '}
          <input className="input" type="date" value={ask.from} max={ask.to || undefined} onChange={(e) => set({ from: e.target.value })} />
        </label>
        <label className="row muted">
          To{' '}
          <input className="input" type="date" value={ask.to} min={ask.from || undefined} onChange={(e) => set({ to: e.target.value })} />
        </label>
      </div>
      <Load state={state}>
        {(body) => (
          <div className="st-bleed">
            <Table
              label="Deliveries"
              cols={COLS}
              rows={listOf(body)}
              onRow={(d) => setOpen(d.id)}
              empty="No deliveries here. Send a test event to try it now."
            />
            {totalOf(body) > 0 && <Pager page={page} size={PAGE} total={totalOf(body)} onPage={setPage} one="delivery" many="deliveries" />}
          </div>
        )}
      </Load>
      {open && <Inspect path={path} id={open} onChanged={changed} onClose={() => setOpen(null)} />}
    </Panel>
  );
}

function Inspect({ path, id, onChanged, onClose }) {
  const { run, busy } = useAct();
  const [resent, setResent] = useState(null); // a delivery sent again from here replaces what is shown
  const state = useLoad(() => api.get(`${path}/${seg(id)}`).then(itemOf), [id]);
  const shown = resent || state.data;
  const again = async () => {
    const out = await run(() => api.post(`${path}/${seg(shown.id)}/redeliver`), 'Sent again. This is the new delivery.');
    if (out === undefined) return;
    setResent(itemOf(out));
    onChanged();
  };
  return (
    <Modal title={shown?.event || 'Delivery'} wide yes="Send again" busy={busy} disabled={!shown} onSubmit={again} onClose={onClose}>
      <Load state={state}>{() => <Delivery delivery={shown} />}</Load>
    </Modal>
  );
}

const HeaderList = ({ headers }) => {
  const items = Object.entries(headers || {}).map(([k, v]) => [k, String(v)]);
  return items.length ? <Facts items={items} /> : <p className="muted">No headers.</p>;
};

/** One delivery with what was sent and what the server answered. */
export function Delivery({ delivery: d }) {
  const answer = d.response;
  return (
    <div className="ok-stack">
      <Facts
        items={[
          ['Result', <Result key="r" of={d.result} />],
          ['Answer', outcomeWords(d)],
          ['Tries', `${d.attempts ?? 0} of ${d.max_attempts ?? 1}`],
          ['Took', durationWords(d.duration_ms) || 'Not measured'],
          ['Queued', fmt.time(d.created_at)],
          d.next_attempt_at
            ? ['Next try', fmt.time(d.next_attempt_at)]
            : ['Last try', d.last_attempt_at ? fmt.time(d.last_attempt_at) : 'None yet'],
        ]}
      />
      {d.replay_of && <p className="muted">This delivery repeats an earlier one: the body and the event id are the same.</p>}
      <strong>What Orkosi sent</strong>
      <HeaderList headers={d.request?.headers} />
      <pre className="st-code">{prettyBody(d.request?.body)}</pre>
      <span className="muted">The signature and the values of your extra headers are never kept in the log.</span>
      <strong>What your server answered</strong>
      {answer ? (
        <>
          <HeaderList headers={answer.headers} />
          {answer.body ? <pre className="st-code">{prettyBody(answer.body)}</pre> : <p className="muted">The answer had no body.</p>}
          <span className="muted">Only the first part of a long answer is kept, and anything that looks like a secret is masked.</span>
        </>
      ) : (
        <p className="muted">Nothing came back.</p>
      )}
    </div>
  );
}
