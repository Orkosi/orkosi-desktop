/**
 * r2-prod-connections.jsx — the head of the Connections list: its three figures (connected, needing attention, still
 * to connect) and the strip of families with the count of each. The figures are counted from the rows the list draws
 * (r2-prod-conn-model.js); while a family is still read the tiles are a skeleton, never a 0 nobody counted.
 */
import { Icon, Skeleton, Stats } from '../../kit.jsx';
import { familyTabs, headFigures } from './r2-prod-conn-model.js';
import './r2-prod-connections.css';

/** The three figures of every row the list holds. `reading`: a family has not answered yet. */
export function ConnectionsHead({ rows, reading }) {
  if (reading) return <Skeleton tiles={3} />;
  const f = headFigures(rows);
  return (
    <Stats
      items={[
        {
          label: 'Connected',
          value: String(f.connected),
          hint: f.connected ? 'Working and in use.' : 'Nothing is connected yet.',
          tone: f.connected ? 'ok' : undefined,
        },
        {
          label: 'Needs attention',
          value: String(f.attention),
          hint: f.attention ? 'A login expired, or a setup is not finished.' : 'Every connection is in order.',
          tone: f.attention ? 'warn' : undefined,
        },
        { label: 'To connect', value: String(f.toConnect), hint: 'Services you can connect from this list.' },
      ]}
    />
  );
}

/** The families side by side, each with its icon and how many rows it has; "All" first. */
export function FamilyStrip({ families, value, onChange, countOf }) {
  return (
    <div className="cn2-strip" role="tablist" aria-label="Type of connection">
      {familyTabs(families, countOf).map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={value === t.id}
          className={value === t.id ? 'is-on' : ''}
          data-family={t.id}
          onClick={() => onChange(t.id)}
        >
          <Icon name={t.icon} size={13} />
          <span>{t.label}</span>
          {t.count !== undefined && t.count !== null && <span className="ok-count">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}
