/**
 * _prospects-lists.jsx: people you bring yourself, a file at a time, and the rule each country has for a first e-mail.
 * Routes (under /marketing/outbound): GET/POST /lists, PATCH/DELETE /lists/:id, POST /lists/:id/import,
 * GET /country-rules.
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { Badge, Empty, Icon, Load, Modal, Panel, SearchBox, Table, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { FileButton, Note, Text, count } from './_parts.jsx';
import { VERDICT, columnReading, fileProblem, importSentences, listSentence, sortCountryRules } from './_byhand-words.js';
import { StartPlan } from './_prospects-people.jsx';

const OUT = '/marketing/outbound';

export default function Lists({ slug, changed }) {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [open, setOpen] = useState(null); // { edit } | { import } | { plan }
  const state = useLoad(() => api.get(`${OUT}/lists`, { product_slug: slug }), [slug]);
  const again = () => {
    state.reload(true);
    changed();
  };
  const close = () => setOpen(null);
  const remove = async (list) => {
    const yes = await confirm({
      title: `Delete the list ${list.name}?`,
      body: `Only the list goes. The ${count(list.prospects, 'person', 'people')} in it stay in Prospects.`,
      yes: 'Delete list',
      danger: true,
    });
    if (yes && (await run(() => api.del(`${OUT}/lists/${seg(list.id)}`), 'List deleted.'))) again();
  };
  const create = (
    <button type="button" className="btn btn-sm" onClick={() => setOpen({ edit: {} })}>
      <Icon name="plus" /> New list
    </button>
  );
  return (
    <div className="ok-stack">
      {asking}
      {open?.edit && (
        <ListWindow
          list={open.edit.id ? open.edit : null}
          slug={slug}
          onClose={close}
          onSaved={() => {
            close();
            again();
          }}
        />
      )}
      {open?.import && <ImportList list={open.import} onClose={close} onDone={again} />}
      {open?.plan && (
        <StartPlan
          body={{ list_id: open.plan.id }}
          who={`the ${count(open.plan.prospects, 'person', 'people')} of ${open.plan.name}`}
          slug={slug}
          onClose={close}
          onDone={again}
        />
      )}
      <Panel title="Your lists" hint="People you already know of, from a file of your own." flush actions={create}>
        <Load
          state={state}
          isEmpty={(b) => !listOf(b).length}
          empty={
            <Empty icon="list-plus" title="No list yet">
              Make a list, then import a CSV file into it.
            </Empty>
          }
        >
          {(body) => (
            <ul className="ok-rows">
              {listOf(body).map((l) => (
                <li key={l.id}>
                  <div className="ok-row">
                    <span className="em-cell ok-row-words">
                      <span className="ok-row-title">{l.name}</span>
                      <span className="muted">{listSentence(l)}</span>
                      {l.source_note && <span className="muted">From: {l.source_note}</span>}
                    </span>
                    <button type="button" className="btn btn-sm" onClick={() => setOpen({ import: l })}>
                      <Icon name="upload" /> Import a file
                    </button>
                    <button type="button" className="btn btn-sm" disabled={!l.prospects} onClick={() => setOpen({ plan: l })}>
                      Reach by hand
                    </button>
                    <button type="button" className="icon-btn" aria-label={`Change ${l.name}`} onClick={() => setOpen({ edit: l })}>
                      <Icon name="pencil" />
                    </button>
                    <button type="button" className="icon-btn" aria-label={`Delete ${l.name}`} disabled={busy} onClick={() => remove(l)}>
                      <Icon name="trash-2" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Load>
      </Panel>
      <Countries />
    </div>
  );
}

function ListWindow({ list, slug, onClose, onSaved }) {
  const { run, busy } = useAct();
  const [name, setName] = useState(list?.name || '');
  const [note, setNote] = useState(list?.source_note || '');
  const save = async () => {
    const body = { name: name.trim(), source_note: note.trim() || null };
    const ask = () => (list ? api.patch(`${OUT}/lists/${seg(list.id)}`, body) : api.post(`${OUT}/lists`, { ...body, product_slug: slug }));
    if (await run(ask, 'List saved.')) onSaved();
  };
  return (
    <Modal title={list ? `Change ${list.name}` : 'New list'} onClose={onClose} onSubmit={save} busy={busy} disabled={!name.trim()}>
      <div className="ok-form">
        <Text label="Name" value={name} onChange={setName} maxLength={120} autoFocus />
        <Text
          label="Where these people come from"
          hint="Your record if you are ever asked."
          rows={2}
          value={note}
          onChange={setNote}
          maxLength={500}
        />
      </div>
    </Modal>
  );
}

function ImportList({ list, onClose, onDone }) {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [file, setFile] = useState(null);
  const [note, setNote] = useState(list.source_note || '');
  const [result, setResult] = useState(null);
  const problem = file ? fileProblem(file) : null;
  const send = async () => {
    const csv = await file.text();
    const rows = Math.max(0, csv.split(/\r?\n/).filter((line) => line.trim()).length - 1);
    const yes = await confirm({
      title: `Import ${count(rows, 'person', 'people')} into ${list.name}?`,
      body: 'They become prospects. Someone you already have is completed, never added twice. Nobody is written to.',
      yes: 'Import them',
    });
    if (!yes) return;
    const out = itemOf(await run(() => api.post(`${OUT}/lists/${seg(list.id)}/import`, { csv, source_note: note.trim() || null })));
    if (!out) return;
    setResult(out);
    onDone();
  };
  if (asking) return asking;
  if (result) {
    const { used, kept } = columnReading(result.columns);
    return (
      <Modal title="Import finished" onClose={onClose}>
        <Note tone={result.added || result.already ? 'ok' : 'warn'}>
          {importSentences(result).map((line) => (
            <p key={line} className="em-sentence">
              {line}
            </p>
          ))}
        </Note>
        {(result.errors || []).slice(0, 20).map((e) => (
          <p key={`${e.line}-${e.reason}`} className="muted em-sentence">
            Row {e.line}: {e.reason}
          </p>
        ))}
        {used.length > 0 && (
          <Table
            label="How the columns were read"
            rows={used}
            keyOf={(c) => c.heading}
            cols={[
              { key: 'heading', label: 'In your file' },
              { key: 'as', label: 'Read as' },
            ]}
          />
        )}
        {kept.length > 0 && <p className="muted em-sentence">Kept with each person as it is: {kept.join(', ')}.</p>}
      </Modal>
    );
  }
  return (
    <Modal
      title={`Import a file into ${list.name}`}
      hint="One person per row, saved as CSV. Someone you already have is completed, never added twice."
      onClose={onClose}
      onSubmit={send}
      yes="Go on"
      busy={busy}
      disabled={!file || Boolean(problem)}
    >
      <div className="ok-form">
        <div className="em-bar">
          <FileButton onFile={setFile}>Choose a CSV file</FileButton>
          <span className="muted">{file?.name}</span>
        </div>
        {problem && <Note tone="bad">{problem}</Note>}
        <Text label="Where these people come from" rows={2} value={note} onChange={setNote} maxLength={500} />
      </div>
    </Modal>
  );
}

function Countries() {
  const [q, setQ] = useState('');
  const state = useLoad(() => api.get(`${OUT}/country-rules`), []);
  const verdict = (value) => {
    const word = VERDICT[value] || { label: fmt.words(value), tone: 'muted' };
    return <Badge tone={word.tone}>{word.label}</Badge>;
  };
  return (
    <Panel
      title="The rule of each country"
      hint="Whether a first e-mail may be written to someone who did not ask for it."
      flush
      actions={<SearchBox value={q} onChange={setQ} placeholder="Find a country" />}
    >
      <Load state={state}>
        {(body) => (
          <Table
            label="The rule of each country"
            rows={sortCountryRules(listOf(body)).filter((r) => String(r.name).toLowerCase().includes(q.trim().toLowerCase()))}
            keyOf={(r) => r.country}
            empty="No country of that name."
            cols={[
              { key: 'name', label: 'Country' },
              { key: 'email_company', label: 'To a company', render: (r) => verdict(r.email_company) },
              { key: 'email_person', label: 'To a person', render: (r) => verdict(r.email_person) },
              { key: 'conditions', label: 'What it asks for', render: (r) => <span className="em-cell">{r.conditions}</span> },
            ]}
          />
        )}
      </Load>
    </Panel>
  );
}
