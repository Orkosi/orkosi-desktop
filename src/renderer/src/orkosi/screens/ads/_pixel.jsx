/**
 * _pixel.jsx — one pixel, opened: how to put it on the website, a test, what it counted, and the events it sent.
 *
 *   GET  /api/marketing/tracking/pixels/:id/install       the line to paste
 *   GET  /api/marketing/tracking/pixels/:id/stats?days    GET …/:id/events?status&limit&offset
 *   POST /api/marketing/tracking/pixels/:id/test-event    `{ event_name, test_event_code }`
 *   POST /api/marketing/tracking/pixels/:id/flush         sends what is waiting
 *   POST /api/marketing/tracking/pixels/:id/rotate-key    a new line; the old one stops working
 *   DELETE /api/marketing/tracking/pixels/:id
 */
import { useState } from 'react';
import { api, listOf, totalOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import {
  Badge,
  Chart,
  Copy,
  Facts,
  Field,
  Icon,
  Load,
  Modal,
  Page,
  Panel,
  Skeleton,
  Stats,
  Table,
  Tabs,
  fmt,
  useAct,
  useConfirm,
  useLoad,
} from '../../kit.jsx';
import { count, isSet } from './_parts.jsx';
import PixelForm from './_pixel-form.jsx';
import { EVENT, PIXEL, canTest, deliveryWords, eventName } from './_tracking-words.js';

const STATUSES = [
  { id: '', label: 'All' },
  { id: 'sent', label: 'Sent' },
  { id: 'queued', label: 'Waiting' },
  { id: 'failed', label: 'Refused' },
];

function TestEvent({ busy, label, onClose, onSend }) {
  const [code, setCode] = useState('');
  return (
    <Modal
      title="Send a test"
      hint="A visit is sent to the network as a test."
      onClose={onClose}
      onSubmit={() => onSend(code.trim())}
      yes="Send it"
      busy={busy}
      disabled={!code.trim()}
    >
      <Field label={label || 'Test event code'} hint="The network shows it on its page for test events.">
        <input className="input" autoFocus value={code} onChange={(e) => setCode(e.target.value)} />
      </Field>
    </Modal>
  );
}

function Events({ base, turn, start }) {
  const [status, setStatus] = useState(start);
  const [size, setSize] = useState(25);
  const read = useLoad(() => api.get(`${base}/events`, { status, limit: size }), [base, status, size, turn]);
  return (
    <Panel
      title="Events"
      flush
      actions={
        <Tabs
          items={STATUSES}
          value={status}
          label="Which events"
          onChange={(s) => {
            setStatus(s);
            setSize(25);
          }}
        />
      }
    >
      <Load state={read} skeleton={<Skeleton rows={4} cols={4} />}>
        {(body) => (
          <>
            <Table
              label="Events"
              rows={listOf(body)}
              empty="No event yet."
              cols={[
                {
                  key: 'name',
                  label: 'Event',
                  render: (e) => (
                    <span className="ad-two">
                      <span>{eventName(e.event_name)}</span>
                      <span className="muted ad-wrap">{e.last_error || e.source_url}</span>
                    </span>
                  ),
                },
                {
                  key: 'value',
                  label: 'Value',
                  align: 'right',
                  render: (e) =>
                    isSet(e.custom_data?.value)
                      ? fmt.money(Math.round(Number(e.custom_data.value) * 100), e.custom_data.currency || 'USD')
                      : '',
                },
                {
                  key: 'status',
                  label: 'State',
                  render: (e) => <Badge tone={EVENT[e.status]?.[0]}>{EVENT[e.status]?.[1] || fmt.words(e.status)}</Badge>,
                },
                { key: 'when', label: 'When', align: 'right', render: (e) => fmt.ago(e.event_time) },
              ]}
            />
            {totalOf(body) > listOf(body).length && size < 200 && (
              <div className="ad-more">
                <button type="button" className="btn btn-sm" onClick={() => setSize(Math.min(200, size + 50))}>
                  Show more
                </button>
              </div>
            )}
          </>
        )}
      </Load>
    </Panel>
  );
}

export default function Pixel({ pixel, platforms, startWith = '', onBack, onChanged }) {
  const { toast } = useOrkosi();
  const base = `/marketing/tracking/pixels/${pixel.id}`;
  const platform = platforms.find((p) => p.id === pixel.platform);
  const [open, setOpen] = useState(null); // 'edit' | 'test'
  const [turn, setTurn] = useState(0);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const install = useLoad(() => api.get(`${base}/install`), [pixel.id, pixel.public_key]);
  const stats = useLoad(() => api.get(`${base}/stats`, { days: 14 }), [pixel.id, turn]);
  const changed = () => {
    setTurn((n) => n + 1);
    onChanged();
  };
  const test = async (code) => {
    const body = { event_name: 'PageView', ...(code ? { test_event_code: code } : {}) };
    const words = platform?.test_without_code
      ? 'The network checked the test and accepted it.'
      : 'Sent. Look for it on the network, under test events.';
    if (!(await run(() => api.post(`${base}/test-event`, body), words))) return;
    setOpen(null);
    changed();
  };
  const flush = async () => {
    const out = await run(() => api.post(`${base}/flush`));
    if (!out) return;
    toast(
      out.failed
        ? `${count(out.sent)} sent, ${count(out.failed)} refused.`
        : out.sent
          ? `${count(out.sent)} sent.`
          : 'Nothing was waiting.',
      out.failed ? 'bad' : 'ok',
    );
    changed();
  };
  const rotate = async () => {
    const body = 'The line on your website stops working until you paste the new one. Websites hosted by Orkosi change on their own.';
    if (!(await confirm({ title: 'Make a new line?', body, yes: 'Make a new one', danger: true }))) return;
    if (await run(() => api.post(`${base}/rotate-key`), 'Here is the new line.')) onChanged();
  };
  const remove = async () => {
    const body = 'What it counted is deleted with it, and the network learns nothing more from it.';
    if (!(await confirm({ title: `Delete "${pixel.name || pixel.pixel_id}"?`, body, yes: 'Delete', danger: true }))) return;
    if (!(await run(() => api.del(base), 'Pixel deleted.'))) return;
    onChanged();
    onBack();
  };
  const needsCode = !pixel.test_event_code && !platform?.test_without_code;
  const [tone, words] = PIXEL[pixel.enabled === false ? 'disabled' : pixel.status] || ['muted', fmt.words(pixel.status)];
  return (
    <Page
      title={pixel.name || pixel.pixel_id}
      hint={pixel.platform_label || platform?.label}
      back={{ label: 'Pixels', onClick: onBack }}
      actions={
        <>
          <Badge tone={tone}>{words}</Badge>
          {canTest(platform) && (
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => (needsCode ? setOpen('test') : test())}>
              Send a test
            </button>
          )}
          <button type="button" className="btn btn-sm" disabled={busy} onClick={flush}>
            Send what waits
          </button>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => setOpen('edit')}>
            <Icon name="pencil" /> Change
          </button>
        </>
      }
    >
      {asking}
      {open === 'edit' && <PixelForm pixel={pixel} platforms={platforms} onClose={() => setOpen(null)} onSaved={changed} />}
      {open === 'test' && <TestEvent busy={busy} label={platform?.test_code_label} onClose={() => setOpen(null)} onSend={test} />}
      {pixel.last_error && <p className="ad-banner">{pixel.last_error}</p>}
      <Load state={stats} skeleton={<Skeleton tiles={4} />}>
        {(s) => (
          <>
            <Stats
              items={[
                { label: 'Events, 14 days', value: count((s.series || []).reduce((n, d) => n + Number(d.events || 0), 0)) },
                { label: 'Conversions', value: count(s.conversions) },
                // (the server gives the worth as a plain number in the workspace's currency, so the formatter's own is used)
                { label: 'Worth', value: fmt.money(Math.round((Number(s.revenue) || 0) * 100)), hint: 'From the value of the purchases' },
                { label: 'Refused', value: count(s.by_status?.failed), tone: s.by_status?.failed ? 'bad' : undefined },
              ]}
            />
            {s.series?.length > 1 && (
              <Panel title="Events a day">
                <Chart
                  label="Events a day"
                  series={[{ label: 'Events', points: s.series.map((d) => ({ x: d.day, y: Number(d.events) })) }]}
                />
              </Panel>
            )}
          </>
        )}
      </Load>
      <Panel
        title="Put it on your website"
        hint="Websites hosted by Orkosi load it on their own. On any other website, paste this line before the end of the head."
        actions={
          <button type="button" className="btn btn-sm" disabled={busy} onClick={rotate}>
            Make a new line
          </button>
        }
      >
        <Load state={install} skeleton={<Skeleton lines={3} />}>
          {(i) => (
            <div className="ok-stack">
              <pre className="ad-snippet">{i.snippet_html}</pre>
              <div>
                <Copy text={i.snippet_html} label="Copy the line" />
              </div>
              <span className="muted">To count something else, like a purchase, call this from the website:</span>
              <pre className="ad-snippet">{i.events_example}</pre>
            </div>
          )}
        </Load>
      </Panel>
      <Events base={base} turn={turn} start={startWith} />
      <Panel title="About it">
        <Facts
          items={[
            [platform?.id_label || 'Pixel id', pixel.pixel_id],
            ['Website', pixel.site_url],
            ['Conversions', deliveryWords(pixel, platform)],
            ['Payments', pixel.metadata?.payment_conversions ? 'Counted as purchases' : 'Not counted'],
            ['Last event', pixel.last_event_at ? fmt.ago(pixel.last_event_at) : 'None yet'],
            ['Last sent to the network', pixel.last_sent_at ? fmt.ago(pixel.last_sent_at) : 'Never'],
          ]}
        />
        <div>
          <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={remove}>
            <Icon name="trash-2" /> Delete the pixel
          </button>
        </div>
      </Panel>
    </Page>
  );
}
