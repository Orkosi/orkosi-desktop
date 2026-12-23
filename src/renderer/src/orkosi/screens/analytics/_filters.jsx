/**
 * _filters.jsx — "show only traffic where …": the filters in force, a way to add one, and the sets of filters the
 * person saved (segments).
 *
 *   POST /api/customer-apps/:appId/insights/stats/segments { name, filters }        DELETE …/segments/:id
 */
import { useState } from 'react';
import { api } from '../../api.js';
import { Field, Icon, Modal, useAct, useConfirm } from '../../kit.jsx';
import { DIMENSIONS, OPERATORS, dimensionWords, filterWords, withFilter } from './_words.js';

const HINTS = {
  page: 'A path like /pricing. * matches one part, ** any depth: /blog/**',
  entry_page: 'A path like /pricing. * matches one part, ** any depth',
  exit_page: 'A path like /pricing. * matches one part, ** any depth',
  country: 'A two-letter country code, like PT',
};

function AddFilter({ goals, properties, onAdd, onClose }) {
  const [dim, setDim] = useState('page');
  const [op, setOp] = useState('is');
  const [value, setValue] = useState('');
  const goal = dim === 'goal';
  const dims = [...Object.keys(DIMENSIONS).filter((d) => d !== 'goal' || goals.length), ...properties];
  return (
    <Modal
      title="Show only traffic where"
      yes="Add filter"
      disabled={!value.trim()}
      onClose={onClose}
      onSubmit={() => onAdd({ dim, op: goal ? 'is' : op, value: value.trim() })}
    >
      <div className="ok-form">
        <Field label="What">
          <select
            className="input select"
            value={dim}
            onChange={(e) => {
              setDim(e.target.value);
              setValue('');
            }}
          >
            {dims.map((d) => (
              <option key={d} value={d}>
                {dimensionWords(d)}
              </option>
            ))}
          </select>
        </Field>
        {!goal && (
          <Field label="How">
            <select className="input select" value={op} onChange={(e) => setOp(e.target.value)}>
              {OPERATORS.map(([id, words]) => (
                <option key={id} value={id}>
                  {words}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Value" hint={HINTS[dim]}>
          {goal ? (
            <select className="input select" value={value} onChange={(e) => setValue(e.target.value)}>
              <option value="">Choose a goal</option>
              {goals.map((g) => (
                <option key={g.id} value={g.name}>
                  {g.name}
                </option>
              ))}
            </select>
          ) : (
            <input className="input" value={value} maxLength={300} autoFocus onChange={(e) => setValue(e.target.value)} />
          )}
        </Field>
      </div>
    </Modal>
  );
}

/** The sets of filters kept under a name. */
function Segments({ stats, segments, canEdit, onApply, onClose, onSaved }) {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const remove = async (s) => {
    if (
      !(await confirm({
        title: `Delete the segment ${s.name}?`,
        body: 'Your numbers stay; only the saved filters go.',
        yes: 'Delete',
        danger: true,
      }))
    )
      return;
    if (await run(() => api.del(`${stats}/segments/${s.id}`), 'Segment deleted.')) onSaved();
  };
  return (
    <>
      <Modal title="Saved segments" hint="Choose one to filter the page by it." onClose={onClose}>
        {segments.length ? (
          <ul className="ok-rows">
            {segments.map((s) => (
              <li key={s.id} className="row">
                <button type="button" className="ok-row" onClick={() => onApply(s.filters)}>
                  <span className="ok-row-words">
                    <span className="ok-row-title">{s.name}</span>
                    <span className="muted">{s.filters.map(filterWords).join(', ')}</span>
                  </span>
                </button>
                {canEdit && (
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={busy}
                    aria-label={`Delete segment ${s.name}`}
                    onClick={() => remove(s)}
                  >
                    <Icon name="trash-2" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">No segment saved yet.</p>
        )}
      </Modal>
      {asking}
    </>
  );
}

function NameSegment({ stats, filters, onClose, onSaved }) {
  const [name, setName] = useState('');
  const { run, busy } = useAct();
  const save = async () => {
    if (!(await run(() => api.post(`${stats}/segments`, { name: name.trim(), filters }), 'Segment saved.'))) return;
    onSaved();
    onClose();
  };
  return (
    <Modal title="Save these filters as a segment" busy={busy} disabled={!name.trim()} onClose={onClose} onSubmit={save}>
      <Field label="Segment name" hint={filters.map(filterWords).join(', ')}>
        <input className="input" value={name} maxLength={120} autoFocus onChange={(e) => setName(e.target.value)} />
      </Field>
    </Modal>
  );
}

export function Filters({ stats, filters, onChange, definitions, properties, onSaved }) {
  const [open, setOpen] = useState(null); // 'add' | 'segments' | 'name'
  const close = () => setOpen(null);
  const segments = definitions?.segments || [];
  const canEdit = definitions?.can_edit === true;
  return (
    <div className="an-bar">
      <button type="button" className="btn btn-sm" onClick={() => setOpen('add')}>
        <Icon name="list-filter" /> Filter
      </button>
      {segments.length > 0 && (
        <button type="button" className="btn btn-sm" onClick={() => setOpen('segments')}>
          Segments
        </button>
      )}
      {filters.map((f) => (
        <span key={`${f.dim}${f.op}`} className="an-chip">
          <span title={filterWords(f)}>{filterWords(f)}</span>
          <button type="button" aria-label={`Remove filter: ${filterWords(f)}`} onClick={() => onChange(filters.filter((x) => x !== f))}>
            <Icon name="x" size={11} />
          </button>
        </span>
      ))}
      {canEdit && filters.length > 0 && (
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOpen('name')}>
          Save as a segment
        </button>
      )}
      {filters.length > 1 && (
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => onChange([])}>
          Clear all
        </button>
      )}
      {open === 'add' && (
        <AddFilter
          goals={definitions?.goals || []}
          properties={properties}
          onClose={close}
          onAdd={(f) => {
            onChange(withFilter(filters, f));
            close();
          }}
        />
      )}
      {open === 'segments' && (
        <Segments
          stats={stats}
          segments={segments}
          canEdit={canEdit}
          onClose={close}
          onSaved={onSaved}
          onApply={(next) => {
            onChange(next);
            close();
          }}
        />
      )}
      {open === 'name' && <NameSegment stats={stats} filters={filters} onClose={close} onSaved={onSaved} />}
    </div>
  );
}
