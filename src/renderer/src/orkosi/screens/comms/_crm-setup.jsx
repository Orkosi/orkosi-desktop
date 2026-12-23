/**
 * _crm-setup.jsx: bringing a spreadsheet into the CRM (looked at first, written only when the person says so), and
 * the CRM's shape: the stages of the pipeline and the fields the owner added.
 * Routes (`/customer-apps/:app/crm`): GET /imports/schema, POST /imports/dry-run, POST /imports/:id/apply,
 * POST /pipelines/:id/stages, PUT /pipelines/:id/stages/order, PATCH/DELETE /stages/:id, GET/POST /custom-fields,
 * PATCH /custom-fields/:id.
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { Badge, Icon, Load, Panel, Rows, Table, Tabs, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { FormModal, wordsOf } from './_parts.jsx';
import { plural } from './_crm-forms.jsx';

const TYPES = [
  { id: 'account', label: 'Accounts' },
  { id: 'person', label: 'People' },
  { id: 'deal', label: 'Deals' },
];
const ACTION = { create: ['Create', 'ok'], update: ['Update', 'info'], skip: ['Skip', 'warn'] };
const FIELD = { text: 'Text', number: 'Number', date: 'Date', choice: 'Choice', boolean: 'Yes or no' };

export function CrmImport({ base, home, onChanged }) {
  const [type, setType] = useState('account');
  const [file, setFile] = useState(null);
  const [plan, setPlan] = useState(null);
  const [report, setReport] = useState(null);
  const { run, busy } = useAct();
  const schema = useLoad(() => api.get(`${base}/imports/schema`, { record_type: type }), [base, type]);
  const start = () => {
    setPlan(null);
    setReport(null);
  };
  const choose = async (picked) => {
    start();
    if (!picked) return setFile(null);
    const csv = await run(async () => {
      const text = await picked.text();
      if (text.length > 5_000_000)
        throw new Error('This file is too large. Split it into files of at most 5 MB and import them one after the other.');
      return text;
    });
    return setFile(typeof csv === 'string' ? { name: picked.name, csv } : null);
  };
  const t = plan?.plan?.totals || {};
  const done = report?.report?.totals || {};
  const rows = [...(plan?.plan?.rows || [])].sort((a, b) => (b.action === 'skip') - (a.action === 'skip') || a.row - b.row);
  return (
    <>
      <Tabs
        items={TYPES}
        value={type}
        label="What the file holds"
        onChange={(id) => {
          setType(id);
          start();
        }}
      />
      <Panel title="1. What the file should look like" hint="A spreadsheet saved as CSV, with the names of the columns on the first row.">
        <Load state={schema}>
          {(body) => {
            const s = itemOf(body);
            return (
              <>
                <p className="muted">{s.match}</p>
                <Table
                  label="Columns"
                  keyOf={(c) => c.column}
                  rows={s.columns}
                  cols={[
                    { key: 'column', label: 'Column', mono: true },
                    {
                      key: 'description',
                      label: 'What it holds',
                      render: (c) => `${c.description}${c.also_read_as?.length ? ` Also read as: ${c.also_read_as.join(', ')}.` : ''}`,
                    },
                    {
                      key: 'required',
                      label: '',
                      render: (c) => (c.required ? <Badge tone="warn">Needed</Badge> : c.custom ? <Badge>Your field</Badge> : ''),
                    },
                  ]}
                />
              </>
            );
          }}
        </Load>
      </Panel>
      <Panel title="2. Check the file" hint="Nothing is written yet: you see what each row would do.">
        <div className="row">
          <input className="input" type="file" accept=".csv,text/csv" aria-label="The file" onChange={(e) => choose(e.target.files[0])} />
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !file}
            onClick={async () => {
              const out = await run(() => api.post(`${base}/imports/dry-run`, { record_type: type, csv: file.csv }));
              if (out) setPlan(itemOf(out));
              setReport(null);
            }}
          >
            Check the file
          </button>
        </div>
        {plan && (
          <div className="ok-stack">
            <p>
              <strong>
                {plural(t.create, 'row')} would be created, {fmt.num(t.update || 0)} updated, {fmt.num(t.skip || 0)} skipped.
              </strong>{' '}
              Nothing was written.
            </p>
            {plan.plan.ignored_columns?.length > 0 && (
              <p className="cm-note is-warn">These columns of the file are not read: {plan.plan.ignored_columns.join(', ')}.</p>
            )}
            <Table
              label="What would happen"
              keyOf={(r) => r.row}
              rows={rows.slice(0, 200)}
              cols={[
                { key: 'row', label: 'Row', align: 'right', width: 60 },
                {
                  key: 'action',
                  label: 'What would happen',
                  render: (r) => <Badge tone={ACTION[r.action]?.[1]}>{ACTION[r.action]?.[0] || fmt.words(r.action)}</Badge>,
                },
                { key: 'label', label: 'Record' },
                {
                  key: 'reason',
                  label: 'Why',
                  render: (r) =>
                    [r.reason, ...(r.also || [])].filter(Boolean).join(' ') || (r.sets?.length ? `Sets: ${r.sets.join(', ')}` : ''),
                },
              ]}
            />
            {rows.length > 200 && <p className="muted">And {fmt.num(rows.length - 200)} more rows.</p>}
          </div>
        )}
      </Panel>
      {plan && (
        <Panel title="3. Import" hint={home.can_admin ? undefined : 'Only an admin of the product can import.'}>
          {report ? (
            <div className="ok-stack">
              <p>
                <strong>{report.status === 'failed' ? 'Nothing was imported.' : 'Imported.'}</strong> {fmt.num(done.created || 0)} created,{' '}
                {fmt.num(done.updated || 0)} updated, {fmt.num(done.skipped || 0)} skipped
                {done.failed > 0 ? `, ${fmt.num(done.failed)} not written` : ''}.
              </p>
              {(report.report?.batches || [])
                .filter((b) => b.failed > 0)
                .map((b) => (
                  <p key={b.batch} className="cm-note is-bad">
                    Rows {b.rows.from} to {b.rows.to} were not written: {b.error}
                  </p>
                ))}
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !home.can_admin || !((t.create || 0) + (t.update || 0))}
              onClick={async () => {
                const out = await run(() => api.post(`${base}/imports/${plan.id}/apply`));
                if (!out) return;
                setReport(itemOf(out));
                onChanged();
              }}
            >
              Import {plural((t.create || 0) + (t.update || 0), 'row')}
            </button>
          )}
        </Panel>
      )}
    </>
  );
}

export function CrmSetup({ base, home, pipeline, onChanged }) {
  const fields = useLoad(() => api.get(`${base}/custom-fields`, { archived: true }), [base]);
  const [stage, setStage] = useState(null);
  const [field, setField] = useState(null);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const can = home.can_admin;
  const stages = [...(pipeline?.stages || [])].sort((a, b) => a.position - b.position);
  const act = async (work, done) => (await run(work, done)) && onChanged();
  const move = (n, by) => {
    const ids = stages.map((s) => s.id);
    [ids[n], ids[n + by]] = [ids[n + by], ids[n]];
    return act(() => api.put(`${base}/pipelines/${pipeline.id}/stages/order`, { stage_ids: ids }));
  };
  return (
    <>
      {asking}
      {!can && <p className="cm-note">Only an admin of the product can change these.</p>}
      <Panel
        flush
        title={`Stages of ${pipeline?.name || 'the pipeline'}`}
        hint="The steps a deal goes through, in order."
        actions={
          can &&
          pipeline && (
            <button type="button" className="btn btn-sm" onClick={() => setStage({})}>
              <Icon name="plus" /> Add a stage
            </button>
          )
        }
      >
        <Rows
          items={stages.map((s, n) => ({
            id: s.id,
            title: s.name,
            right: can && (
              <>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Move ${s.name} up`}
                  disabled={busy || n === 0}
                  onClick={() => move(n, -1)}
                >
                  <Icon name="arrow-up" />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Move ${s.name} down`}
                  disabled={busy || n === stages.length - 1}
                  onClick={() => move(n, 1)}
                >
                  <Icon name="arrow-down" />
                </button>
                <button type="button" className="btn btn-sm" onClick={() => setStage(s)}>
                  Rename
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy || stages.length === 1}
                  onClick={async () =>
                    (await confirm({
                      title: `Remove the stage "${s.name}"?`,
                      body: 'Move its deals to another stage first.',
                      yes: 'Remove',
                      danger: true,
                    })) && act(() => api.del(`${base}/stages/${s.id}`), 'Stage removed.')
                  }
                >
                  Remove
                </button>
              </>
            ),
          }))}
        />
      </Panel>
      <Panel
        flush
        title="Your own fields"
        hint="What you want to know about a deal, an account or a person, beyond what is already there."
        actions={
          can && (
            <button type="button" className="btn btn-sm" onClick={() => setField({ record_type: 'deal', type: 'text' })}>
              <Icon name="plus" /> Add a field
            </button>
          )
        }
      >
        <Load state={fields}>
          {(body) => (
            <Table
              label="Fields"
              empty="No field of your own yet."
              rows={listOf(body)}
              cols={[
                { key: 'label', label: 'Field' },
                { key: 'record_type', label: 'On', render: (f) => TYPES.find((t) => t.id === f.record_type)?.label },
                {
                  key: 'type',
                  label: 'Holds',
                  render: (f) => `${FIELD[f.type] || fmt.words(f.type)}${f.options?.length ? `: ${f.options.join(', ')}` : ''}`,
                },
                { key: 'archived', label: '', render: (f) => (f.archived ? <Badge>Archived</Badge> : '') },
                {
                  key: 'do',
                  label: '',
                  align: 'right',
                  render: (f) =>
                    can && (
                      <span className="cm-actions">
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setField({ ...f, options: (f.options || []).join(', ') })}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={busy}
                          onClick={async () =>
                            (await run(() => api.patch(`${base}/custom-fields/${f.id}`, { archived: !f.archived }))) && fields.reload(true)
                          }
                        >
                          {f.archived ? 'Bring back' : 'Archive'}
                        </button>
                      </span>
                    ),
                },
              ]}
            />
          )}
        </Load>
      </Panel>
      {stage && (
        <FormModal
          title={stage.id ? 'Rename the stage' : 'Add a stage'}
          start={stage}
          fields={[{ key: 'name', label: 'Name', required: true, max: 200 }]}
          onClose={() => setStage(null)}
          onSave={async (v) => {
            await (stage.id ? api.patch(`${base}/stages/${stage.id}`, v) : api.post(`${base}/pipelines/${pipeline.id}/stages`, v));
            onChanged();
          }}
        />
      )}
      {field && (
        <FormModal
          title={field.id ? 'Change the field' : 'Add a field'}
          start={field}
          fields={(v) => [
            !field.id && { key: 'record_type', label: 'On', type: 'select', options: TYPES },
            { key: 'label', label: 'Name', required: true, max: 200 },
            !field.id && {
              key: 'type',
              label: 'Holds',
              type: 'select',
              options: Object.entries(FIELD).map(([id, label]) => ({ id, label })),
            },
            v.type === 'choice' && {
              key: 'options',
              label: 'Choices',
              type: 'area',
              rows: 3,
              hint: 'One on each line, or separated by commas.',
              required: true,
            },
          ]}
          onClose={() => setField(null)}
          onSave={async (v) => {
            const body = v.options === undefined ? v : { ...v, options: wordsOf(v.options) };
            await (field.id ? api.patch(`${base}/custom-fields/${field.id}`, body) : api.post(`${base}/custom-fields`, body));
            fields.reload(true);
          }}
        />
      )}
    </>
  );
}
