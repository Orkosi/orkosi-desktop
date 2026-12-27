/**
 * analytics-experiments.jsx: Experiments. A second version of a page shown to half of the visitors; the goal picked
 * tells which version converts better, and the winner is kept when the difference is real.
 * Routes (`/customer-apps/:app`): GET/POST /experiments, POST /experiments/:id/start, POST /experiments/:id/end
 * { keep: 'a'|'b' }, DELETE /experiments/:id; GET /insights/stats/definitions (the goals of the site).
 * The service keeps the feature behind its own switch: the list then says so (`meta.enabled`), nothing can be
 * started or created, and what exists can still be ended or deleted, as on the website.
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { Badge, Empty, Field, Icon, Load, Modal, Page, Panel, Skeleton, Table, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Note, withApp } from './_parts.jsx';
import { OFF_WORDS, SIDES, actionsOf, bodyOf, changeWords, emptyChange, goalWords, statusWords, verdictOf } from './experiments-model.js';
import './experiments.css';

const INTRO =
  'Try a second version of a page on half of your visitors. The goal you pick tells which version converts better; keep the winner when the difference is real.';

/** The numbers of each version, and what they mean so far. */
function Results({ exp }) {
  const r = exp.results || {};
  const verdict = verdictOf(r.state);
  return (
    <>
      <Table
        label={`Results of ${exp.name}`}
        rows={SIDES.map(([side, words]) => ({ id: side, words, ...(r[side] || {}) }))}
        cols={[
          { key: 'words', label: 'Version' },
          { key: 'visitors', label: 'Visitors', align: 'right', render: (row) => fmt.num(row.visitors ?? 0) },
          { key: 'conversions', label: 'Conversions', align: 'right', render: (row) => fmt.num(row.conversions ?? 0) },
          { key: 'rate', label: 'Rate', align: 'right', render: (row) => fmt.pct(row.rate ?? 0) },
        ]}
      />
      <p className="ex-verdict" data-verdict={r.state || 'not_enough_data'}>
        <Badge tone={verdict.tone}>{verdict.label}</Badge>
        {r.message && <span>{r.message}</span>}
      </p>
      {exp.status === 'ended' && exp.winner === 'b' && (
        <p className="ex-line muted">Every visitor now sees B through your site tag. Delete this experiment to show the original again.</p>
      )}
    </>
  );
}

/** One experiment: its name and state, the page and the goal, the changes of B, its numbers and its buttons. */
function Card({ exp, can, busy, onStart, onKeep, onDelete }) {
  const status = statusWords(exp);
  return (
    <article className="ex-card" data-experiment-status={exp.status} aria-label={exp.name}>
      <div className="ex-head">
        <div className="ex-title">
          <h3>{exp.name}</h3>
          <Badge tone={status.tone} status={exp.status}>
            {status.label}
          </Badge>
        </div>
        <div className="ex-actions">
          {can.start && (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={busy || can.off}
              title={can.off ? OFF_WORDS : undefined}
              onClick={() => onStart(exp)}
            >
              <Icon name="play" /> Start
            </button>
          )}
          {can.keep && (
            <>
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => onKeep(exp, 'a')}>
                Keep A
              </button>
              <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => onKeep(exp, 'b')}>
                Keep B
              </button>
            </>
          )}
          {can.del && (
            <button
              type="button"
              className="icon-btn"
              aria-label={`Delete experiment ${exp.name}`}
              title={`Delete experiment ${exp.name}`}
              disabled={busy}
              onClick={() => onDelete(exp)}
            >
              <Icon name="trash-2" />
            </button>
          )}
        </div>
      </div>
      <p className="ex-line muted">
        Page <code>{exp.page_path}</code>, goal {exp.goal_name || 'deleted since'}
      </p>
      {exp.changes?.length > 0 && (
        <ul className="ex-changes">
          {exp.changes.map((c, i) => (
            <li key={i}>{changeWords(c)}</li>
          ))}
        </ul>
      )}
      {exp.status === 'draft' ? (
        <p className="ex-line muted">Not started. Press Start when the page is live: half of your visitors will see B from then on.</p>
      ) : (
        <Results exp={exp} />
      )}
    </article>
  );
}

/** One change of version B as the form takes it: its kind, what is on the page now, what shows instead. */
function ChangeRow({ change, index, onChange, onRemove, canRemove }) {
  const image = change.kind === 'image';
  const set = (key) => (e) => onChange({ ...change, [key]: e.target.value });
  return (
    <div className="ex-change">
      <Field label="Kind">
        <select className="select" value={change.kind} onChange={set('kind')}>
          <option value="text">Text</option>
          <option value="image">Picture</option>
        </select>
      </Field>
      <Field label={image ? 'Picture address now' : 'Text now on the page'}>
        <input
          className="input"
          value={change.find}
          maxLength={2000}
          placeholder={image ? '/images/hero.jpg' : 'Book a table'}
          onChange={set('find')}
        />
      </Field>
      <Field label={image ? 'New picture address' : 'Show instead'}>
        <input
          className="input"
          value={change.replace}
          maxLength={2000}
          placeholder={image ? 'https://…/hero-2.jpg' : 'Reserve your table'}
          onChange={set('replace')}
        />
      </Field>
      <button
        type="button"
        className="icon-btn"
        aria-label={`Remove change ${index + 1}`}
        title={`Remove change ${index + 1}`}
        disabled={!canRemove}
        onClick={onRemove}
      >
        <Icon name="x" />
      </button>
    </div>
  );
}

/** The window of a new experiment: the page, the goal, the changes of B and a name of its own. */
function NewExperiment({ at, goals, onClose, onMade }) {
  const [page, setPage] = useState('/');
  const [goal, setGoal] = useState(goals.length === 1 ? String(goals[0].id) : '');
  const [name, setName] = useState('');
  const [changes, setChanges] = useState([emptyChange()]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const out = bodyOf({ page_path: page, goal_id: goal, name, changes });
    if (out.error) return setError(out.error);
    setBusy(true);
    setError('');
    try {
      const made = itemOf(await api.post(at, out.body));
      onMade(made);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const setChange = (i, next) => setChanges((all) => all.map((c, n) => (n === i ? next : c)));
  return (
    <Modal
      title="New experiment"
      hint="Half of the visitors of the page see your changes (B), the other half the page as it is (A). The goal tells which version converts better."
      yes="Create experiment"
      wide
      busy={busy}
      onClose={onClose}
      onSubmit={save}
    >
      <Field label="Page" hint="The path on your site: / for the home page, /pricing, /book.">
        <input className="input" value={page} maxLength={300} placeholder="/" required onChange={(e) => setPage(e.target.value)} />
      </Field>
      <Field
        label="Goal"
        hint={
          goals.length
            ? 'A goal is a form sent, a click on a marked button, a purchase or a page reached. Goals are made in Analytics, Explore.'
            : 'No goals yet: add one in Analytics, Visitors, then come back here.'
        }
      >
        <select className="select" value={goal} required onChange={(e) => setGoal(e.target.value)}>
          <option value="">{goals.length ? 'Pick a goal' : 'No goals yet'}</option>
          {goals.map((g) => (
            <option key={g.id} value={String(g.id)}>
              {goalWords(g)}
            </option>
          ))}
        </select>
      </Field>
      <fieldset className="ex-group">
        <legend>Version B: what changes</legend>
        {changes.map((c, i) => (
          <ChangeRow
            key={i}
            change={c}
            index={i}
            canRemove={changes.length > 1}
            onChange={(next) => setChange(i, next)}
            onRemove={() => setChanges((all) => all.filter((_, n) => n !== i))}
          />
        ))}
        <p className="muted">
          A text is swapped where the whole text of a heading, a paragraph, a button or a link matches it. A picture is swapped by its
          address.
        </p>
        {changes.length < 10 && (
          <div>
            <button type="button" className="btn btn-sm" onClick={() => setChanges((all) => [...all, emptyChange()])}>
              <Icon name="plus" /> Add another change
            </button>
          </div>
        )}
      </fieldset>
      <Field label="Name (optional)">
        <input className="input" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
      </Field>
      {error && (
        <p className="ok-field-error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}

function Experiments({ app, base }) {
  const at = `/customer-apps/${seg(app.id)}/experiments`;
  const list = useLoad(() => api.get(at, { limit: 100 }), [at]);
  const defs = useLoad(() => api.get(`${base}/stats/definitions`), [base]);
  const [making, setMaking] = useState(false);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const meta = list.data?.meta || {};
  const enabled = meta.enabled !== false;
  const canEdit = meta.can_edit !== false;
  const goals = Array.isArray(itemOf(defs.data)?.goals) ? itemOf(defs.data).goals : [];
  const again = () => list.reload(true);
  const act = async (work, done) => (await run(work, done)) !== undefined && again();
  const onStart = (exp) => act(() => api.post(`${at}/${seg(exp.id)}/start`), 'Started: half of the visitors see B from now on.');
  const onKeep = (exp, keep) =>
    act(() => api.post(`${at}/${seg(exp.id)}/end`, { keep }), `Ended. Every visitor now sees ${keep.toUpperCase()}.`);
  const onDelete = async (exp) => {
    const yes = await confirm({
      title: `Delete experiment ${exp.name}?`,
      body:
        exp.winner === 'b'
          ? 'The page goes back to the original for every visitor. This cannot be undone.'
          : 'Its numbers are gone with it. This cannot be undone.',
      yes: 'Delete',
      danger: true,
    });
    if (yes) await act(() => api.del(`${at}/${seg(exp.id)}`), 'Deleted.');
  };
  const newButton = canEdit && enabled && (
    <button type="button" className="btn btn-sm btn-primary" onClick={() => setMaking(true)}>
      <Icon name="plus" /> New experiment
    </button>
  );
  const rows = listOf(list.data);
  return (
    <Page title="Experiments" hint={INTRO} actions={rows.length > 0 ? newButton : null}>
      {asking}
      {list.data && !enabled && (
        <div role="status">
          <Note icon="lock">{OFF_WORDS}</Note>
        </div>
      )}
      <Panel title="Your experiments" hint="Visitors and conversions of each version, humans only">
        <Load
          state={list}
          skeleton={<Skeleton rows={2} />}
          isEmpty={(b) => !listOf(b).length}
          empty={
            <Empty icon="flask-conical" title="No experiments yet" action={newButton || null}>
              {canEdit
                ? 'Pick a page and a goal, write the new text or picture, and start. Each visitor sees one version until you keep the winner.'
                : 'The owner of this product has not started an experiment.'}
            </Empty>
          }
        >
          {(body) => (
            <div className="ex-list">
              {listOf(body).map((exp) => (
                <Card
                  key={exp.id}
                  exp={exp}
                  can={actionsOf(exp, { canEdit, enabled })}
                  busy={busy}
                  onStart={onStart}
                  onKeep={onKeep}
                  onDelete={onDelete}
                />
              ))}
            </div>
          )}
        </Load>
      </Panel>
      {making && <NewExperiment at={at} goals={goals} onClose={() => setMaking(false)} onMade={again} />}
    </Page>
  );
}

export default withApp(Experiments);
