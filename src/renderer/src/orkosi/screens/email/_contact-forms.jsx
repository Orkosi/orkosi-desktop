/**
 * _contact-forms.jsx: the windows of Contacts: add one person, import a file or pasted rows, and the lists.
 * Routes: POST /email-marketing/contacts, POST /email-marketing/contacts/import, POST/PATCH/DELETE
 * /email-marketing/lists. A person is only ever subscribed when the reader says they agreed.
 */
import { useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Icon, Modal, useAct, useConfirm } from '../../kit.jsx';
import { FileButton, Note, Pick, Text, Tick, count, wordsToList } from './_parts.jsx';

export function ContactForm({ lists, onClose, onSaved }) {
  const { product, toast } = useOrkosi();
  const { run, busy } = useAct();
  const [form, setForm] = useState({
    email: '',
    first_name: '',
    last_name: '',
    company: '',
    phone: '',
    tags: '',
    list: '',
    consent: false,
  });
  const set = (key) => (value) => setForm((was) => ({ ...was, [key]: value }));
  const save = async () => {
    const body = { email: form.email.trim() };
    for (const key of ['first_name', 'last_name', 'company', 'phone']) if (form[key].trim()) body[key] = form[key].trim();
    if (form.tags.trim()) body.tags = wordsToList(form.tags);
    if (form.list) body.list_ids = [Number(form.list) || form.list];
    if (form.consent) body.consent = true;
    const out = itemOf(await run(() => api.post('/email-marketing/contacts', body, { product_slug: product?.slug })));
    if (!out) return;
    toast(
      out.status === 'subscribed'
        ? 'Contact saved. They receive your campaigns.'
        : 'Contact saved. They receive no campaign until they agree to hear from you.',
      'ok',
    );
    onSaved();
    onClose();
  };
  return (
    <Modal
      title="Add a contact"
      onClose={onClose}
      onSubmit={save}
      yes="Add contact"
      busy={busy}
      disabled={!/^\S+@\S+\.\S+$/.test(form.email.trim())}
    >
      <div className="ok-form">
        <Text label="E-mail address" type="email" value={form.email} onChange={set('email')} autoFocus />
        <div className="ok-form-row">
          <Text label="First name" value={form.first_name} onChange={set('first_name')} />
          <Text label="Last name" value={form.last_name} onChange={set('last_name')} />
        </div>
        <div className="ok-form-row">
          <Text label="Company" value={form.company} onChange={set('company')} />
          <Text label="Phone" value={form.phone} onChange={set('phone')} />
        </div>
        <Text label="Tags" hint="Put a comma between them." value={form.tags} onChange={set('tags')} />
        {lists.length > 0 && (
          <Pick label="List" value={form.list} onChange={set('list')} options={[['', 'No list'], ...lists.map((l) => [l.id, l.name])]} />
        )}
        <Tick checked={form.consent} onChange={set('consent')}>
          This person agreed to receive e-mail from me
        </Tick>
      </div>
    </Modal>
  );
}

/** How many rows a pasted or chosen file has under its first line. */
const rowsOf = (csv) =>
  Math.max(0, csv.split(/\r?\n/).filter((line) => line.trim()).length - (/@/.test(csv.split(/\r?\n/)[0] || '') ? 0 : 1));

export function ImportForm({ lists, onClose, onDone }) {
  const { product } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [csv, setCsv] = useState('');
  const [name, setName] = useState('');
  const [list, setList] = useState('');
  const [tags, setTags] = useState('');
  const [consent, setConsent] = useState(false);
  const [result, setResult] = useState(null);
  const rows = rowsOf(csv);
  const tooLarge = csv.length > 2_000_000;

  const send = async () => {
    const yes = await confirm({
      title: `Import ${count(rows, 'person', 'people')}?`,
      body: `They are added to the contacts of ${product?.name} as people who agreed to hear from you. No e-mail is sent now; your next campaign can reach them.`,
      yes: 'Import them',
    });
    if (!yes) return;
    const body = { csv, consent: true };
    if (list) body.list_id = Number(list) || list;
    if (tags.trim()) body.tags = wordsToList(tags);
    const out = itemOf(await run(() => api.post('/email-marketing/contacts/import', body, { product_slug: product?.slug })));
    if (!out) return;
    setResult(out);
    onDone();
  };

  if (asking) return asking;
  if (result)
    return (
      <Modal title="Import finished" onClose={onClose}>
        <Note tone={result.inserted || result.updated ? 'ok' : 'warn'} title={`${count(result.inserted, 'contact', 'contacts')} added`}>
          {[
            result.updated ? `${count(result.updated, 'contact', 'contacts')} already there and updated.` : '',
            result.opted_out ? `${count(result.opted_out, 'person', 'people')} had unsubscribed before and stay so.` : '',
            result.skipped ? `${count(result.skipped, 'row was', 'rows were')} left out.` : '',
            result.truncated
              ? `Only the first ${Number(result.max_rows).toLocaleString()} rows were read. Import the rest as another file.`
              : '',
            result.checking ? 'Their addresses are being checked now.' : '',
          ]
            .filter(Boolean)
            .join(' ')}
        </Note>
        {result.errors?.length > 0 && (
          <ul className="muted">
            {result.errors.slice(0, 20).map((e, n) => (
              <li key={n}>
                Line {e.line}: {e.reason}
              </li>
            ))}
          </ul>
        )}
      </Modal>
    );
  return (
    <Modal
      title="Import contacts"
      hint="A CSV file, or rows pasted from a spreadsheet. The first line names the columns; one of them is the e-mail address."
      onClose={onClose}
      onSubmit={send}
      yes={rows ? `Import ${count(rows, 'person', 'people')}` : 'Import'}
      busy={busy}
      disabled={!rows || !consent || tooLarge}
    >
      <div className="ok-form">
        <div className="em-bar">
          <FileButton
            onFile={async (file) => {
              setCsv(await file.text());
              setName(file.name);
            }}
          >
            Choose a CSV file
          </FileButton>
          <span className="muted">{name}</span>
        </div>
        <Text
          label="Or paste the rows"
          rows={7}
          mono
          value={csv}
          onChange={setCsv}
          placeholder={'email,first name,last name,company\nname@example.com,Name,Surname,Company'}
          error={tooLarge ? 'This is too much for one import. Split it into smaller files.' : undefined}
        />
        <div className="ok-form-row">
          {lists.length > 0 && (
            <Pick
              label="Put them in a list"
              value={list}
              onChange={setList}
              options={[['', 'No list'], ...lists.map((l) => [l.id, l.name])]}
            />
          )}
          <Text label="Tags" hint="Put a comma between them." value={tags} onChange={setTags} />
        </div>
        <Tick checked={consent} onChange={setConsent}>
          These people agreed to receive e-mail from me
        </Tick>
      </div>
    </Modal>
  );
}

export function ListsWindow({ lists, onClose, onChanged }) {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [name, setName] = useState('');
  const [renaming, setRenaming] = useState(null);

  const add = async () => {
    const out = await run(() => api.post('/email-marketing/lists', { name: name.trim() }), 'List made.');
    if (!out) return;
    setName('');
    onChanged();
  };
  const rename = async () => {
    const out = await run(() => api.patch(`/email-marketing/lists/${seg(renaming.id)}`, { name: renaming.name.trim() }), 'Saved.');
    if (!out) return;
    setRenaming(null);
    onChanged();
  };
  const remove = async (list) => {
    const yes = await confirm({
      title: `Delete the list ${list.name}?`,
      body: `The ${count(list.member_count, 'person', 'people')} in it stay in your contacts. Only the list goes.`,
      yes: 'Delete list',
      danger: true,
    });
    if (yes && (await run(() => api.del(`/email-marketing/lists/${seg(list.id)}`), 'List deleted.'))) onChanged();
  };

  if (asking) return asking;
  return (
    <Modal title="Lists" hint="A campaign goes to everyone who is subscribed, or to one list." onClose={onClose}>
      <ul className="ok-rows">
        {lists.map((list) => (
          <li key={list.id}>
            <div className="ok-row">
              {renaming?.id === list.id ? (
                <>
                  <input
                    className="input"
                    aria-label="Name of the list"
                    value={renaming.name}
                    onChange={(e) => setRenaming({ ...renaming, name: e.target.value })}
                  />
                  <button type="button" className="btn btn-sm btn-primary" disabled={busy || !renaming.name.trim()} onClick={rename}>
                    Save
                  </button>
                </>
              ) : (
                <>
                  <span className="ok-row-words">
                    <span className="ok-row-title">{list.name}</span>
                    <span className="muted">
                      {count(list.member_count, 'person', 'people')}, {Number(list.subscribed_count || 0).toLocaleString()} subscribed
                    </span>
                  </span>
                  <button type="button" className="icon-btn" aria-label={`Rename ${list.name}`} onClick={() => setRenaming(list)}>
                    <Icon name="pencil" />
                  </button>
                  {!list.is_default && (
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Delete ${list.name}`}
                      disabled={busy}
                      onClick={() => remove(list)}
                    >
                      <Icon name="trash-2" />
                    </button>
                  )}
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
      {!lists.length && <p className="muted">No list yet.</p>}
      <div className="em-bar">
        <span className="ok-search">
          <input
            className="input"
            aria-label="Name of a new list"
            placeholder="Name of a new list"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </span>
        <button type="button" className="btn" disabled={busy || !name.trim()} onClick={add}>
          <Icon name="plus" /> Add list
        </button>
      </div>
    </Modal>
  );
}
