/**
 * _health-alerts.jsx — App health › Alerts: what went over a limit, and the limits themselves. A limit is set here:
 * the server keeps one for each measure.
 *
 *   GET  /api/telemetry/:appId/alerts
 *   GET  /api/telemetry/:appId/alert-thresholds
 *   POST /api/telemetry/:appId/alert-thresholds { metric, threshold_value, enabled }
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Field, Icon, Load, Modal, Panel, Skeleton, Table, Toggle, fmt, toneOf, useAct, useLoad } from '../../kit.jsx';

/** What can have a limit, and the unit it is told in. */
const MEASURES = {
  error_rate: ['Error rate', '%'],
  errors: ['Errors', ''],
  p95_duration_ms: ['Slowest calls (p95)', 'ms'],
  avg_duration_ms: ['Average duration', 'ms'],
  invocations: ['Function calls', ''],
  throttles: ['Calls held back', ''],
  max_concurrency: ['Calls at the same moment', ''],
};
const nameOf = (metric) => MEASURES[metric]?.[0] || fmt.words(metric);
const valueOf = (t) => {
  const unit = MEASURES[t.metric]?.[1];
  return `${fmt.num(t.threshold_value)}${unit === '%' ? '%' : unit ? ` ${unit}` : ''}`;
};

function Limit({ limit, taken, base, onClose, onSaved }) {
  const [metric, setMetric] = useState(limit?.metric || Object.keys(MEASURES).find((m) => !taken.includes(m)) || 'error_rate');
  const [value, setValue] = useState(limit ? String(limit.threshold_value) : '');
  const [enabled, setEnabled] = useState(limit ? limit.enabled !== false : true);
  const { run, busy } = useAct();
  const save = async () => {
    const body = { metric, threshold_value: Number(value), enabled };
    if (!(await run(() => api.post(`${base}/alert-thresholds`, body), 'Saved.'))) return;
    onSaved();
    onClose();
  };
  const unit = MEASURES[metric]?.[1];
  return (
    <Modal
      title={limit ? nameOf(metric) : 'New limit'}
      hint="An alert is raised when the measure goes over this."
      busy={busy}
      disabled={value === '' || !(Number(value) >= 0)}
      onClose={onClose}
      onSubmit={save}
    >
      <div className="ok-form">
        {!limit && (
          <Field label="Measure">
            <select className="input select" value={metric} onChange={(e) => setMetric(e.target.value)}>
              {Object.entries(MEASURES).map(([id, [words]]) => (
                <option key={id} value={id} disabled={taken.includes(id)}>
                  {words}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label={unit ? `Limit (${unit})` : 'Limit'}>
          <input className="input" type="number" min={0} step="any" value={value} autoFocus onChange={(e) => setValue(e.target.value)} />
        </Field>
        <Toggle checked={enabled} onChange={setEnabled} label="Raise an alert" hint="Off keeps the number without watching it." />
      </div>
    </Modal>
  );
}

export function Alerts({ base }) {
  const { role } = useOrkosi();
  const [open, setOpen] = useState(null); // a limit, or 'new'
  const alerts = useLoad(() => api.get(`${base}/alerts`), [base]);
  const limits = useLoad(() => api.get(`${base}/alert-thresholds`), [base]);
  // (a limit on the platform's own cost of hosting is not the customer's to read)
  const known = listOf(limits.data).filter((t) => t.metric !== 'estimated_cost_usd');
  const works = role !== 'viewer';
  const add = works && known.length < Object.keys(MEASURES).length && (
    <button type="button" className="btn btn-sm" onClick={() => setOpen('new')}>
      <Icon name="plus" /> New limit
    </button>
  );
  return (
    <>
      <Panel title="Active alerts" flush>
        <Load
          state={alerts}
          skeleton={<Skeleton rows={2} cols={3} />}
          isEmpty={(body) => !listOf(body).length}
          empty={
            <Empty icon="shield-check" title="No alerts">
              An alert shows here when a measure goes over one of your limits.
            </Empty>
          }
        >
          {(body) => (
            <Table
              label="Active alerts"
              rows={listOf(body)}
              cols={[
                { key: 'severity', label: 'How bad', render: (a) => <Badge tone={toneOf(a.severity)}>{fmt.words(a.severity)}</Badge> },
                {
                  key: 'message',
                  label: 'What happened',
                  render: (a) => (
                    <span className="an-plan">
                      <span>{nameOf(a.alert_type)}</span>
                      {a.message && <span className="muted">{a.message}</span>}
                    </span>
                  ),
                },
                { key: 'at', label: 'When', render: (a) => fmt.ago(a.created_at) },
              ]}
            />
          )}
        </Load>
      </Panel>
      <Panel title="Alert thresholds" hint="The limits that raise an alert" flush actions={known.length > 0 && add}>
        <Load
          state={limits}
          skeleton={<Skeleton rows={3} cols={3} />}
          isEmpty={() => !known.length}
          empty={
            <Empty icon="trending-up" title="No thresholds configured" action={add}>
              Set a limit to be told when something is unusual.
            </Empty>
          }
        >
          {() => (
            <Table
              label="Alert thresholds"
              rows={known}
              keyOf={(t) => t.metric}
              onRow={works ? setOpen : undefined}
              cols={[
                { key: 'metric', label: 'Measure', render: (t) => nameOf(t.metric) },
                { key: 'value', label: 'Limit', align: 'right', render: valueOf },
                {
                  key: 'enabled',
                  label: 'State',
                  render: (t) => <Badge tone={t.enabled ? 'ok' : 'muted'}>{t.enabled ? 'Watching' : 'Off'}</Badge>,
                },
              ]}
            />
          )}
        </Load>
      </Panel>
      {open && (
        <Limit
          limit={open === 'new' ? null : open}
          taken={known.map((t) => t.metric)}
          base={base}
          onClose={() => setOpen(null)}
          onSaved={() => limits.reload(true)}
        />
      )}
    </>
  );
}
