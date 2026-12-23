/**
 * _contact-detail.jsx: one contact: who they are, whether they can be written to, their lists, and what happened with
 * them. Routes: GET, PATCH and DELETE /email-marketing/contacts/:id, GET
 * /email-marketing/people/contacts/:id/profile.
 */
import { useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { Badge, Columns, Facts, Icon, Load, Page, Panel, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Note, Pick, Text, Tick, wordsToList } from './_parts.jsx';
import { CHECKS, CHECK_REASONS, CONTACT_STATUS } from './_words.js';

const FIELDS = ['first_name', 'last_name', 'company', 'phone'];

export default function ContactDetail({ id, lists, onBack }) {
  const state = useLoad(
    () => Promise.all([api.get(`/email-marketing/contacts/${seg(id)}`), api.get(`/email-marketing/people/contacts/${seg(id)}/profile`)]),
    [id],
  );
  const contact = itemOf(state.data?.[0]);
  const profile = itemOf(state.data?.[1]);
  const name = [contact?.first_name, contact?.last_name].filter(Boolean).join(' ');
  return (
    <Page title={contact?.email || 'Contact'} hint={name} back={{ label: 'Contacts', onClick: onBack }}>
      <Load state={state}>
        {() => <Contact key={id} id={id} c={contact} profile={profile} lists={lists} onBack={onBack} reload={state.reload} />}
      </Load>
    </Page>
  );
}

function Contact({ id, c, profile, lists, onBack, reload }) {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [form, setForm] = useState(() => ({
    ...Object.fromEntries(FIELDS.map((key) => [key, c[key] || ''])),
    tags: (c.tags || []).join(', '),
    status: c.status || 'not_subscribed',
    list_ids: (c.list_ids || (profile.lists || []).map((l) => l.id)).map(String),
  }));
  const set = (key) => (value) => setForm((was) => ({ ...was, [key]: value }));

  const save = async () => {
    const body = Object.fromEntries(FIELDS.map((key) => [key, form[key].trim()]));
    body.tags = wordsToList(form.tags);
    body.list_ids = form.list_ids.map((v) => Number(v) || v);
    if (form.status !== c.status) body.status = form.status;
    if (body.status === 'subscribed') {
      const yes = await confirm({
        title: 'Did this person agree?',
        body: `${c.email} will receive your campaigns from now on. Only do this when they told you they want to.`,
        yes: 'Yes, they agreed',
      });
      if (!yes) return;
    }
    if (await run(() => api.patch(`/email-marketing/contacts/${seg(id)}`, body), 'Contact saved.')) reload(true);
  };
  const remove = async () => {
    const yes = await confirm({
      title: 'Delete this contact?',
      body: `${c.email} is deleted from your contacts. This cannot be undone.`,
      yes: 'Delete contact',
      danger: true,
    });
    if (yes && (await run(() => api.del(`/email-marketing/contacts/${seg(id)}`), 'Contact deleted.'))) onBack();
  };

  const [words, tone] = CONTACT_STATUS[c.status] || [fmt.words(c.status)];
  const [checkWords, checkTone] = CHECKS[c.check_status || 'unchecked'] || CHECKS.unchecked;
  // (a person who came back, or complained, is set by what happened; the server refuses to undo it by hand)
  const choices = ['subscribed', 'not_subscribed', 'unsubscribed', ...(['bounced', 'complained'].includes(c.status) ? [c.status] : [])];
  return (
    <div className="ok-stack">
      {asking}
      {c.check_suggestion && (
        <Note tone="warn" title="The address may be misspelt">
          Did they mean {c.check_suggestion}?
        </Note>
      )}
      <Columns wide>
        <Panel
          title="Details"
          actions={
            <>
              <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={remove}>
                <Icon name="trash-2" /> Delete
              </button>
              <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={save}>
                Save
              </button>
            </>
          }
        >
          <div className="ok-form">
            <div className="ok-form-row">
              <Text label="First name" value={form.first_name} onChange={set('first_name')} />
              <Text label="Last name" value={form.last_name} onChange={set('last_name')} />
            </div>
            <div className="ok-form-row">
              <Text label="Company" value={form.company} onChange={set('company')} />
              <Text label="Phone" value={form.phone} onChange={set('phone')} />
            </div>
            <Text label="Tags" hint="Put a comma between them." value={form.tags} onChange={set('tags')} />
            <Pick label="Status" value={form.status} onChange={set('status')} options={choices.map((s) => [s, CONTACT_STATUS[s][0]])} />
            {lists.length > 0 && (
              <div className="ok-field">
                <span className="ok-field-label">Lists</span>
                <div className="em-ticks">
                  {lists.map((l) => (
                    <Tick
                      key={l.id}
                      checked={form.list_ids?.includes(String(l.id))}
                      onChange={(on) =>
                        set('list_ids')(on ? [...form.list_ids, String(l.id)] : form.list_ids.filter((v) => v !== String(l.id)))
                      }
                    >
                      {l.name}
                    </Tick>
                  ))}
                </div>
              </div>
            )}
          </div>
        </Panel>
        <Panel title="Can they be written to?">
          <Facts
            items={[
              [
                'Status',
                <Badge key="s" tone={tone}>
                  {words}
                </Badge>,
              ],
              [
                'Address',
                <Badge key="c" tone={checkTone}>
                  {checkWords}
                </Badge>,
              ],
              ['Why', CHECK_REASONS[c.check_reason]],
              ['Added', fmt.date(c.created_at)],
              ['Last e-mail', fmt.ago(c.last_email_at)],
              ['Last opened', fmt.ago(c.last_open_at)],
              ['Last clicked', fmt.ago(c.last_click_at)],
            ]}
          />
        </Panel>
      </Columns>
      <Panel title="What happened" flush>
        {profile.timeline?.length ? (
          <ul className="ok-rows">
            {profile.timeline.slice(0, 60).map((item, n) => (
              <li key={n}>
                <div className="ok-row">
                  <span className="ok-row-words">
                    <span className="ok-row-title">{item.title || fmt.words(item.kind)}</span>
                    {item.detail && <span className="muted">{item.detail}</span>}
                  </span>
                  <span className="ok-row-right">{fmt.time(item.at)}</span>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="ok-none muted">Nothing happened with this person yet.</p>
        )}
      </Panel>
    </div>
  );
}
