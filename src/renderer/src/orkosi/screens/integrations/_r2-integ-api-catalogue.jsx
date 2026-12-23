/**
 * _r2-integ-api-catalogue.jsx — what the API offers, under the keys: the areas a program can call today and the ones
 * that open next, each with what it does, who uses it, how it is paid and the key permissions it asks for. The rows
 * are the one list (_r2-integ-api-catalogue.js); the creative API is read as early access when the server says it
 * is open for this workspace.
 *
 *   GET /api/settings/api-keys/scopes    { scopes, creative: { open, scopes, … } }
 */
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Out, Panel, Skeleton, useLoad } from '../../kit.jsx';
import {
  API_CHARGE_LABELS,
  API_DOCS_SLUG,
  API_SOON_ANCHOR,
  areasByStatus,
  creativeAccessOf,
  summaryLine,
} from './_r2-integ-api-catalogue.js';
import './r2-integ.css';

const SOON_WORDS = {
  soon: {
    title: 'Coming soon',
    note: 'Designed and not open yet. Nothing in this list can be called today.',
    link: 'How the creative API will work',
  },
  early: {
    title: 'Early access',
    note: 'Open for this workspace before it opens to everyone. Give a key the creative permissions to call it.',
    link: 'How the creative API works',
  },
};

function Area({ area, origin, earlyAccess }) {
  const soon = area.status === 'soon' && !earlyAccess;
  return (
    <li data-area={area.id} data-status={earlyAccess && area.status === 'soon' ? 'early-access' : area.status}>
      <div className="r2i-catalogue-words">
        <div className="row">
          <strong>{area.name}</strong>
          {soon && <Badge>Soon</Badge>}
          {earlyAccess && area.status === 'soon' && <Badge tone="info">Early access</Badge>}
          {area.charge && <Badge tone={area.charge === 'free' ? 'ok' : 'muted'}>{API_CHARGE_LABELS[area.charge]}</Badge>}
        </div>
        <p>{area.summary}</p>
        <p className="muted">Example: {area.useCase}</p>
        {!soon && area.scopes.length > 0 && (
          <p className="muted">
            Permissions: <span className="mono">{area.scopes.join(', ')}</span>
          </p>
        )}
        {!soon && area.docsAnchor && <Out href={`${origin}/docs/${API_DOCS_SLUG}#${area.docsAnchor}`}>Docs</Out>}
      </div>
    </li>
  );
}

export function ApiCatalogue() {
  const { origin } = useOrkosi();
  const form = useLoad(() => api.get('/settings/api-keys/scopes'), []);
  // (a read of the creative access that failed leaves the areas "soon": the catalogue itself is the app's own list)
  const early = form.data === undefined && !form.error ? null : Boolean(creativeAccessOf(itemOf(form.data)));
  const words = early ? SOON_WORDS.early : SOON_WORDS.soon;
  const live = areasByStatus('live');
  const soon = areasByStatus('soon');
  return (
    <>
      <Panel
        flush
        title="What you can call today"
        hint={`${summaryLine(Boolean(early))} Every area below answers now, with a key from this page.`}
      >
        <ul className="r2i-catalogue" aria-label="What you can call today" data-testid="api-live">
          {live.map((a) => (
            <Area key={a.id} area={a} origin={origin} earlyAccess={false} />
          ))}
        </ul>
      </Panel>
      <Panel
        flush
        title={words.title}
        hint={words.note}
        actions={<Out href={`${origin}/docs/${API_DOCS_SLUG}#${API_SOON_ANCHOR}`}>{words.link}</Out>}
      >
        {early === null ? (
          <div className="r2i-pad">
            <Skeleton rows={3} cols={2} />
          </div>
        ) : (
          <ul className="r2i-catalogue" aria-label={words.title} data-testid="api-soon">
            {soon.map((a) => (
              <Area key={a.id} area={a} origin={origin} earlyAccess={early} />
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
