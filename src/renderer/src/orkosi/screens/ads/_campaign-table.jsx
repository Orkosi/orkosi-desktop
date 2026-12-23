/**
 * _campaign-table.jsx — the campaigns as a table, each row with what the website's list says of it: the mark of its
 * network, its name and goal, its pixel, why it has no numbers yet (never a zero nobody measured), its state (and
 * "paused at its limit" when that is why), its budget (or the sum of its ad sets'), the spend against its limit as a
 * bar, the last 7 days in numbers, and a menu of its actions.
 */
import { api } from '../../api.js';
import { NetworkMark } from '../../NetworkMark.jsx';
import { Meter, StatusBadge, Table, fmt, useAct } from '../../kit.jsx';
import { CampaignActions } from './_campaign-menu.jsx';
import { capMeter, ctrPercent, hasMetrics, isImported, metricsHint, returnWords } from './_campaign-model.js';
import { budgetWords, goalWords, money, networkWords } from './_parts.jsx';

/** Why a row has no numbers, with the thing that gets them: reading them again, or the account to connect. */
function Hint({ campaign, onChanged, onAccounts }) {
  const { run, busy } = useAct();
  const hint = metricsHint(campaign);
  if (!hint) return null;
  const sync = async () => {
    if (await run(() => api.post(`/marketing/ads/campaigns/${campaign.id}/sync`, {}), 'The numbers were read again.')) onChanged();
  };
  const act = hint.action === 'sync' && campaign.external_id ? sync : hint.action === 'accounts' && onAccounts ? onAccounts : null;
  return (
    <span className={`ada-hint is-${hint.tone}`} data-hint={campaign.metrics_status}>
      {hint.words}
      {act && (
        <button type="button" disabled={busy} onClick={(e) => (e.stopPropagation(), act())}>
          {hint.action === 'sync' ? 'Read them now' : 'Ad accounts'}
        </button>
      )}
    </span>
  );
}

/** The spend against the limit: the amounts, then the bar; a campaign without a limit says what it spent. */
function Cap({ campaign: c }) {
  const m = capMeter(c);
  if (!m || !c.external_id) return <span className="muted">—</span>;
  if (m.kind === 'none') return <span className="muted">{money(m.spent, c.currency)} spent, no limit</span>;
  return (
    <span className="ada-cap" title={`${money(m.spent, c.currency)} of ${money(m.total, c.currency)}`}>
      <span className="ada-cap-words">
        <span>{money(m.spent, c.currency)}</span>
        <span className="muted">
          {Math.round(m.pct)}% of {m.kind === 'cap' ? 'the limit' : 'the total'}
        </span>
      </span>
      <Meter value={m.spent} of={m.total} tone={m.tone === 'ok' ? 'ok' : undefined} />
    </span>
  );
}

const num = (c, value) => (hasMetrics(c) ? fmt.num(value ?? 0) : '—');

export default function CampaignTable({ rows, onOpen, onChanged, onEdit, onAccounts }) {
  return (
    <div className="ada-table">
      <Table
        label="Campaigns"
        rows={rows}
        onRow={(c) => onOpen(c.id)}
        cols={[
          {
            key: 'name',
            label: 'Campaign',
            width: '30%',
            render: (c) => (
              <span className="ada-name">
                <NetworkMark id={c.provider || 'meta'} tile size={14} />
                <span className="ad-two">
                  <strong>{c.name}</strong>
                  <span className="muted">
                    {networkWords(c.provider)}, {goalWords(c.objective).toLowerCase()}
                    {isImported(c) ? ', imported' : ''}
                    {c.tracking_pixel_name ? `, pixel ${c.tracking_pixel_name}` : ''}
                  </span>
                  <Hint campaign={c} onChanged={onChanged} onAccounts={onAccounts} />
                </span>
              </span>
            ),
          },
          {
            key: 'status',
            label: 'State',
            render: (c) => (
              <span className="ad-inline">
                {c.paused_reason === 'spend_cap' ? (
                  <StatusBadge status="paused" label="Paused at its limit" />
                ) : (
                  <StatusBadge status={c.status} />
                )}
                {c.sync_status && c.sync_status !== 'synced' && c.sync_status !== 'local' && c.sync_status !== c.status && (
                  <StatusBadge status={c.sync_status} />
                )}
              </span>
            ),
          },
          { key: 'budget', label: 'Budget', render: (c) => <span className="ad-wrap">{budgetWords(c)}</span> },
          { key: 'cap', label: 'Spent against the limit', render: (c) => <Cap campaign={c} /> },
          { key: 'impressions', label: 'Shown, 7 days', align: 'right', render: (c) => num(c, c.metrics_7d?.impressions) },
          { key: 'clicks', label: 'Clicks', align: 'right', render: (c) => num(c, c.metrics_7d?.clicks) },
          {
            key: 'ctr',
            label: 'Click rate',
            align: 'right',
            render: (c) => (hasMetrics(c) && ctrPercent(c.metrics_7d?.ctr) !== null ? fmt.pct(ctrPercent(c.metrics_7d.ctr), true) : '—'),
          },
          {
            key: 'spend',
            label: 'Spent, 7 days',
            align: 'right',
            render: (c) =>
              hasMetrics(c) && c.metrics_7d?.spend_cents !== undefined ? fmt.money(c.metrics_7d.spend_cents || 0, c.currency) : '—',
          },
          { key: 'results', label: 'Results', align: 'right', render: (c) => num(c, c.metrics_7d?.conversions) },
          { key: 'return', label: 'Return', align: 'right', render: (c) => (hasMetrics(c) ? returnWords(c.metrics_7d?.roas) : '—') },
          {
            key: 'x',
            label: '',
            align: 'right',
            render: (c) => <CampaignActions campaign={c} onChanged={onChanged} onEdit={onEdit} onOpen={onOpen} />,
          },
        ]}
      />
    </div>
  );
}
