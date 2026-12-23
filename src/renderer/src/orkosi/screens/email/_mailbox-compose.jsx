/**
 * _mailbox-compose.jsx: writing a message: a new one, an answer, one to pass on, or a draft taken up again. Written
 * as plain text; kept as a draft at the server, sent now (with the mailbox's own time to take it back) or later.
 * Routes (under /apps/:id/mailbox): GET/POST/PUT/DELETE /drafts, POST /drafts/:id/send, POST /drafts/:id/cancel,
 * POST /drafts/:id/attachments, DELETE /drafts/:id/attachments/:index, GET /addresses.
 */
import { useEffect, useRef, useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Icon, Load, Page, Panel, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { FileButton, Note, Pick, Text, count, htmlToText, wordsToList } from './_parts.jsx';
import { comingTime, composeTitle, isAddress, sendBlocker } from './_mailbox-words.js';
import { When } from './_mailbox-when.jsx';

const addresses = (list) =>
  (list || [])
    .map((p) => (typeof p === 'string' ? p : p?.address))
    .filter(Boolean)
    .join(', ');
const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** The words as the simplest HTML there is: the server sends both forms of a message, and they must say the same. */
const textToHtml = (text) =>
  text
    .split(/\n{2,}/)
    .map((p) => `<p>${escape(p).replace(/\n/g, '<br>')}</p>`)
    .join('');

export default function Compose({ base, start, undo, onBack }) {
  // a draft of the list has no copies and no whole text: it is read in full first
  const whole = useLoad(() => api.get(`${base}/drafts/${seg(start.id)}`), [base, start.id], { skip: !start.id });
  const draft = start.id ? itemOf(whole.data) : start;
  if (!draft)
    return (
      <Page title="Message" hint="" back={{ label: 'Mailbox', onClick: onBack }}>
        <Load state={whole}>{() => null}</Load>
      </Page>
    );
  return <Writer base={base} draft={draft} undo={undo} onBack={onBack} />;
}

function Writer({ base, draft, undo, onBack }) {
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [id, setId] = useState(draft.id || null);
  const [form, setForm] = useState(() => ({
    to: addresses(draft.to),
    cc: addresses(draft.cc),
    bcc: addresses(draft.bcc),
    subject: draft.subject || '',
    text: draft.text || htmlToText(draft.html),
    from: draft.from_address || '',
  }));
  const [files, setFiles] = useState(draft.attachments || []);
  const kept = useRef(JSON.stringify(form));
  const [more, setMore] = useState(Boolean(form.cc || form.bcc));
  const [leaving, setLeaving] = useState(null); // { until } while the message can still be taken back
  const box = useLoad(() => api.get(`${base}/addresses`), [base]);
  const from = itemOf(box.data) || {};
  const others = (from.addresses || []).filter((a) => a.active);
  const set = (key) => (value) => setForm((was) => ({ ...was, [key]: value }));
  const lists = { to: wordsToList(form.to), cc: wordsToList(form.cc), bcc: wordsToList(form.bcc) };
  const everyone = [...lists.to, ...lists.cc, ...lists.bcc];
  const wrong = everyone.find((a) => !isAddress(a));
  const stops = wrong
    ? `${wrong} is not a whole address.`
    : sendBlocker({ ...lists, subject: form.subject, text: form.text, attachments: files });

  const store = async () => {
    const body = { ...lists, subject: form.subject };
    // (words nobody touched keep the form they were written in on the website)
    if (!id || form.text !== JSON.parse(kept.current).text) Object.assign(body, { text: form.text, html: textToHtml(form.text) });
    if (form.from) body.from_address = form.from;
    const out = itemOf(id ? await api.put(`${base}/drafts/${seg(id)}`, body) : await api.post(`${base}/drafts`, { mode: 'new', ...body }));
    kept.current = JSON.stringify(form);
    if (out?.id) setId(out.id);
    return out?.id || id;
  };
  const attach = (file) =>
    run(async () => {
      const mine = await store();
      const out = itemOf(await api.upload(`${base}/drafts/${seg(mine)}/attachments`, [{ field: 'file', file }]));
      setFiles(out?.attachments || []);
    });
  const detach = (a) =>
    run(async () => {
      const out = itemOf(await api.del(`${base}/drafts/${seg(id)}/attachments/${seg(a.index)}`));
      setFiles(out?.attachments || []);
    });
  const save = () => run(store, 'Kept in Drafts.');

  const send = async (at) => {
    const who = everyone.length === 1 ? everyone[0] : count(everyone.length, 'person', 'people');
    const yes = await confirm({
      title: at ? `Send this ${comingTime(at)}?` : `Send this e-mail to ${who}?`,
      body: at
        ? `"${form.subject}" goes to ${who} then. You can stop it in Scheduled before it leaves.`
        : undo > 0
          ? `"${form.subject}" goes to ${everyone.join(', ')}. You have ${undo} seconds to take it back.`
          : `"${form.subject}" goes to ${everyone.join(', ')}. It cannot be taken back.`,
      yes: at ? 'Send later' : 'Send',
    });
    if (!yes) return;
    const out = itemOf(
      await run(async () => {
        const mine = await store();
        return api.post(`${base}/drafts/${seg(mine)}/send`, at ? { at } : undo > 0 ? { undo: true } : {});
      }),
    );
    if (!out) return;
    if (at) {
      toast(`It leaves ${comingTime(at)}.`, 'ok');
      onBack();
    } else if (out.undo_until) setLeaving({ until: out.undo_until, id: out.draft?.id || id });
    else {
      const left = [...(out.suppressed || []), ...(out.not_mailed || [])];
      toast(left.length ? `Sent, but not to ${left.map((p) => p.address || p).join(', ')}.` : 'Sent.', left.length ? undefined : 'ok');
      onBack();
    }
  };
  const takeBack = async () => {
    if (await run(() => api.post(`${base}/drafts/${seg(leaving.id || id)}/cancel`), 'Taken back. It is a draft again.')) setLeaving(null);
  };
  const discard = async () => {
    const yes = await confirm({ title: 'Discard this message?', body: 'What was written is lost.', yes: 'Discard', danger: true });
    if (!yes) return;
    if (!id || (await run(() => api.del(`${base}/drafts/${seg(id)}`), 'Discarded.'))) onBack();
  };
  const leave = async () => {
    // what was written is never lost by going back
    if (!leaving && JSON.stringify(form) !== kept.current && (form.text.trim() || everyone.length)) {
      if (wrong) {
        toast(`${wrong} is not a whole address, so the draft could not be kept.`);
        return;
      }
      if (!(await save())) return;
    }
    onBack();
  };

  if (leaving)
    return (
      <Page title="On its way" hint="" back={{ label: 'Mailbox', onClick: onBack }}>
        <Leaving until={leaving.until} busy={busy} onUndo={takeBack} onGone={onBack} />
      </Page>
    );
  return (
    <Page
      title={composeTitle({ ...draft, subject: '' })}
      hint=""
      narrow
      back={{ label: 'Mailbox', onClick: leave }}
      actions={
        <>
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={discard}>
            Discard
          </button>
          <button type="button" className="btn" disabled={busy || Boolean(wrong)} onClick={save}>
            Keep as a draft
          </button>
          <button type="button" className="btn btn-primary" disabled={busy || Boolean(stops)} onClick={() => send(null)}>
            <Icon name="send" /> Send
          </button>
        </>
      }
    >
      {asking}
      {draft.error && (
        <Note tone="bad" title="This message was not sent.">
          {draft.error}
        </Note>
      )}
      <Panel label="Message">
        <div className="ok-form">
          {others.length > 0 && (
            <Pick
              label="From"
              value={form.from}
              onChange={set('from')}
              options={[['', from.main || from.primary || 'The address of this product'], ...others.map((a) => [a.address, a.address])]}
            />
          )}
          <Text label="To" hint="Put a comma between addresses, five at most." value={form.to} onChange={set('to')} autoFocus={!form.to} />
          {more ? (
            <div className="ok-form-row">
              <Text label="Copy to" value={form.cc} onChange={set('cc')} />
              <Text label="Hidden copy to" value={form.bcc} onChange={set('bcc')} />
            </div>
          ) : (
            <div className="row">
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setMore(true)}>
                Add a copy
              </button>
            </div>
          )}
          <Text label="Subject" value={form.subject} onChange={set('subject')} maxLength={300} />
          <Text label="Message" rows={14} value={form.text} onChange={set('text')} autoFocus={Boolean(form.to)} />
          <div className="em-bar">
            <FileButton accept="" disabled={busy || Boolean(wrong)} onFile={attach}>
              Attach a file
            </FileButton>
            {files.map((a) => (
              <button
                key={a.index}
                type="button"
                className="btn btn-sm"
                disabled={busy}
                title="Take this file off"
                onClick={() => detach(a)}
              >
                <Icon name="paperclip" size={12} /> {a.filename} ({fmt.bytes(a.size)}) <Icon name="x" size={11} />
              </button>
            ))}
          </div>
          <div className="row between">
            <span className="muted">{stops || 'Written as plain text. Your signature is added when it leaves.'}</span>
            <div className="em-bar">
              <When kind="send" disabled={busy || Boolean(stops)} onPick={send} />
            </div>
          </div>
        </div>
      </Panel>
    </Page>
  );
}

/** The seconds in which a sent message can be taken back. */
function Leaving({ until, busy, onUndo, onGone }) {
  const [left, setLeft] = useState(() => Math.max(0, Math.ceil((new Date(until) - Date.now()) / 1000)));
  const gone = useRef(onGone);
  gone.current = onGone;
  useEffect(() => {
    const timer = setInterval(() => {
      const s = Math.ceil((new Date(until) - Date.now()) / 1000);
      setLeft(Math.max(0, s));
      if (s <= 0) {
        clearInterval(timer);
        gone.current();
      }
    }, 500);
    return () => clearInterval(timer);
  }, [until]);
  return (
    <Note
      tone="ok"
      title={`Your message leaves in ${count(left, 'second', 'seconds')}.`}
      action={
        <button type="button" className="btn btn-sm" disabled={busy || !left} onClick={onUndo}>
          Take it back
        </button>
      }
    />
  );
}
