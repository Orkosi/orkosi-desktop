/**
 * _campaign-editor.jsx: a campaign that has not left: its words, who it goes to, what it costs and what still stops
 * it, how it reads, a test, and sending it now or later. Everything that sends says how many people it reaches.
 * Routes: PATCH/DELETE /email-marketing/campaigns/:id, GET …/estimate, GET …/preview, POST …/test, POST …/send,
 * POST …/cancel, GET /email-marketing/lists, POST /email-marketing/templates/from-campaign.
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Facts, Icon, Load, Modal, Page, Panel, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { MailText, Note, Pick, Text, count } from './_parts.jsx';
import { BodyField } from './_body-field.jsx';
import { BLOCKER_PAGE, MERGE_FIELDS, START_BODY, campaignState, deleteDraft, localInput, testSentence } from './_words.js';

const formOf = (c) => ({
  name: c.name || '',
  subject: c.subject || '',
  preheader: c.preheader || '',
  from_name: c.from_name || '',
  reply_to: c.reply_to || '',
  list_id: c.list_id ? String(c.list_id) : '',
  audience_scope: c.audience_scope || 'product',
  body: c.body_format === 'html' ? c.body_html || '' : c.body_source || (c.body_html ? '' : START_BODY),
});

export default function CampaignEditor({ campaign, onBack, reload }) {
  const { me, product, go, toast } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [form, setForm] = useState(() => formOf(campaign));
  const [kept, setKept] = useState(() => JSON.stringify(formOf(campaign)));
  const [later, setLater] = useState(false);
  const [testing, setTesting] = useState(false);
  // a body made on the website's drawing board has HTML and no written source: it is edited as the HTML it is
  const html = campaign.body_format === 'html' || (!campaign.body_source && Boolean(campaign.body_html));
  const path = `/email-marketing/campaigns/${seg(campaign.id)}`;
  const changed = JSON.stringify(form) !== kept;
  const scheduled = campaign.status === 'scheduled';

  const lists = useLoad(() => api.get('/email-marketing/lists'), []);
  const estimate = useLoad(() => api.get(`${path}/estimate`), [campaign.id, kept]);
  const preview = useLoad(() => api.get(`${path}/preview`), [campaign.id, kept]);
  const facts = itemOf(estimate.data);
  const reaches = Number(facts?.audience?.eligible || 0);
  const people = count(reaches, 'person', 'people');
  const set = (key) => (value) => setForm((was) => ({ ...was, [key]: value }));

  const save = async (say = 'Saved.') => {
    const { body, list_id, ...rest } = form;
    const out = await run(
      () =>
        api.patch(path, {
          ...rest,
          list_id: list_id ? Number(list_id) || list_id : null,
          ...(html
            ? { body_format: 'html', body_html: body }
            : { body_format: 'markdown', body_source: body, body_style: campaign.body_style || undefined }),
        }),
      say,
    );
    if (!out) return false;
    setKept(JSON.stringify(form));
    return true;
  };

  /** The numbers the question names are the ones of what was just saved, never those of an older draft. */
  const askToSend = async (at) => {
    if (changed && !(await save(null))) return;
    const fresh = itemOf(await run(() => api.get(`${path}/estimate`)));
    if (!fresh) return;
    if (!fresh.can_send) {
      estimate.setData({ data: fresh });
      setLater(false);
      return;
    }
    const n = count(fresh.audience?.eligible, 'person', 'people');
    const cost = fresh.price?.credits ? ` It costs about ${count(fresh.price.credits, 'credit', 'credits')}.` : '';
    setLater(false);
    const yes = await confirm({
      title: at ? `Send to ${n} on ${fmt.time(at)}?` : `Send this campaign to ${n}?`,
      body: `"${form.subject}" goes to ${n}, from ${fresh.sender?.from || 'your sender'}.${cost} ${at ? 'You can still cancel before it leaves.' : 'An e-mail that has left cannot be taken back.'}`,
      yes: at ? 'Schedule it' : `Send to ${n}`,
    });
    if (!yes) return;
    if (await run(() => api.post(`${path}/send`, at ? { schedule_at: at } : {}), at ? 'Scheduled.' : 'Your campaign is on its way.'))
      reload();
  };

  const sendTest = async (to) => {
    setTesting(false);
    const yes = await confirm({
      title: 'Send 1 test e-mail?',
      body: `It goes to ${to} only, as the campaign reads now. A test is charged like one e-mail.`,
      yes: 'Send the test',
    });
    if (!yes || (changed && !(await save(null)))) return;
    const out = itemOf(await run(() => api.post(`${path}/test`, { to })));
    if (out) toast(testSentence(out, to), 'ok');
  };

  const unschedule = async () => {
    const yes = await confirm({
      title: 'Cancel this campaign?',
      body: 'It will not leave at its time. Nobody has received it.',
      yes: 'Cancel campaign',
      danger: true,
    });
    if (yes && (await run(() => api.post(`${path}/cancel`), 'Campaign cancelled.'))) reload();
  };
  const remove = async () => {
    if ((await confirm(deleteDraft(campaign.name))) && (await run(() => api.del(path), 'Draft deleted.'))) onBack();
  };
  const [words, tone] = campaignState(campaign);

  return (
    <Page
      title={form.name || 'Campaign'}
      hint={scheduled ? `Leaves ${fmt.time(campaign.scheduled_at)}.` : 'Not sent yet.'}
      back={{ label: 'Campaigns', onClick: onBack }}
      actions={
        <>
          <Badge tone={tone}>{words}</Badge>
          <button type="button" className="btn" disabled={busy || !changed} onClick={() => save()}>
            Save
          </button>
          <button type="button" className="btn" disabled={busy} onClick={() => setTesting(true)}>
            <Icon name="flask-conical" /> Send a test
          </button>
          {scheduled ? (
            <button type="button" className="btn btn-danger" disabled={busy} onClick={unschedule}>
              Cancel campaign
            </button>
          ) : (
            <>
              <button type="button" className="btn" disabled={busy || !facts?.can_send} onClick={() => setLater(true)}>
                <Icon name="clock" /> Send later
              </button>
              <button type="button" className="btn btn-primary" disabled={busy || !facts?.can_send} onClick={() => askToSend(null)}>
                <Icon name="send" /> Send now
              </button>
            </>
          )}
        </>
      }
    >
      {asking}
      {later && <Later onClose={() => setLater(false)} onPick={askToSend} busy={busy} people={people} />}
      {testing && <SendTest own={me?.email} busy={busy} onClose={() => setTesting(false)} onSend={sendTest} />}
      <div className="ok-stack">
        {(facts?.blockers || []).map((b) => {
          const [page, label] = BLOCKER_PAGE[b.code] || [];
          return (
            <Note
              key={b.code}
              tone="bad"
              title={b.message}
              action={
                page && (
                  <button type="button" className="btn btn-sm" onClick={() => go(page)}>
                    {label}
                  </button>
                )
              }
            />
          );
        })}
        {(facts?.warnings || []).map((w) => (
          <Note key={w.code} tone="warn">
            {w.message}
          </Note>
        ))}
        <div className="em-split">
          <div className="ok-stack">
            <Panel title="The e-mail">
              <div className="ok-form">
                <Text label="Subject" value={form.subject} onChange={set('subject')} maxLength={300} />
                <Text
                  label="Preview text"
                  hint="The line shown after the subject in an inbox."
                  value={form.preheader}
                  onChange={set('preheader')}
                />
                <BodyField
                  html={html}
                  label={html ? 'The e-mail, as HTML' : 'The e-mail'}
                  hint={
                    html
                      ? 'This e-mail was made as HTML, so its source is edited here.'
                      : `# makes a title, **bold**, - a list. A link alone on its line becomes a button. You can use ${MERGE_FIELDS.map((f) => `{{${f}}}`).join(', ')}.`
                  }
                  rows={16}
                  value={form.body}
                  onChange={set('body')}
                />
              </div>
            </Panel>
            <Panel title="Who it goes to and from">
              <div className="ok-form">
                <Text label="Name of the campaign" hint="Only you see it." value={form.name} onChange={set('name')} />
                <div className="ok-form-row">
                  <Pick
                    label="People"
                    value={form.list_id}
                    onChange={set('list_id')}
                    options={[
                      ['', 'Everyone subscribed'],
                      ...listOf(lists.data).map((l) => [l.id, `${l.name} (${l.subscribed_count ?? l.member_count ?? 0})`]),
                    ]}
                  />
                  <Pick
                    label="Whose contacts"
                    value={form.audience_scope}
                    onChange={set('audience_scope')}
                    options={[
                      ['product', `Only ${product?.name || 'this product'}`],
                      ['workspace', 'The whole workspace'],
                    ]}
                  />
                </div>
                <div className="ok-form-row">
                  <Text label="From name" value={form.from_name} onChange={set('from_name')} placeholder="The name of your sender" />
                  <Text
                    label="Answers go to"
                    type="email"
                    value={form.reply_to}
                    onChange={set('reply_to')}
                    placeholder="The address of your sender"
                  />
                </div>
              </div>
            </Panel>
          </div>
          <div className="ok-stack">
            <Panel title="Before it leaves">
              <Load state={estimate}>
                {() => (
                  <Facts
                    items={[
                      ['It reaches', people],
                      [
                        'Left out',
                        facts.audience?.held_back ? `${count(facts.audience.held_back, 'address', 'addresses')} not confirmed yet` : null,
                      ],
                      ['Asked not to be written to', facts.audience?.suppressed ? fmt.num(facts.audience.suppressed) : null],
                      ['Price', facts.price?.credits !== undefined ? count(facts.price.credits, 'credit', 'credits') : null],
                      ['From', facts.sender?.from],
                      ['Answers go to', facts.sender?.reply_to],
                      [
                        'Can still send today',
                        facts.quota?.daily ? `${fmt.num(facts.quota.remaining)} of ${fmt.num(facts.quota.daily)}` : null,
                      ],
                    ]}
                  />
                )}
              </Load>
              {changed && <p className="muted">Save to count again and to read the e-mail as it is now.</p>}
            </Panel>
            <Panel
              title="How it reads"
              hint="As text, with the name of an example person. The colours and the pictures are in the e-mail itself."
            >
              <Load state={preview}>
                {(body) => {
                  const mail = itemOf(body) || {};
                  return <MailText from={mail.from} subject={mail.subject} text={mail.text} html={mail.html} />;
                }}
              </Load>
            </Panel>
            <div className="row">
              <button
                type="button"
                className="btn btn-sm"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api.post('/email-marketing/templates/from-campaign', { campaign_id: Number(campaign.id) || campaign.id });
                  }, 'Kept as a template.')
                }
              >
                <Icon name="copy" /> Keep as a template
              </button>
              {!scheduled && (
                <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={remove}>
                  <Icon name="trash-2" /> Delete draft
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </Page>
  );
}

function Later({ onClose, onPick, busy, people }) {
  const [at, setAt] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
    return localInput(d);
  });
  const time = new Date(at);
  const good = at && !Number.isNaN(time.getTime()) && time.getTime() > Date.now() + 60_000;
  return (
    <Modal
      title="Send later"
      hint={`It goes to ${people} at the time you choose, on your own clock.`}
      onClose={onClose}
      onSubmit={() => onPick(time.toISOString())}
      yes="Go on"
      busy={busy}
      disabled={!good}
    >
      <Text
        label="Day and time"
        type="datetime-local"
        value={at}
        onChange={setAt}
        error={good ? undefined : 'Choose a time that is still to come.'}
      />
    </Modal>
  );
}

function SendTest({ own, onClose, onSend, busy }) {
  const [to, setTo] = useState(own || '');
  return (
    <Modal
      title="Send a test"
      hint="One e-mail to one person: the address below. Nobody of your contacts receives it."
      onClose={onClose}
      onSubmit={() => onSend(to.trim())}
      yes="Go on"
      busy={busy}
      disabled={!/^\S+@\S+\.\S+$/.test(to.trim())}
    >
      <Text label="Send it to" type="email" value={to} onChange={setTo} autoFocus />
    </Modal>
  );
}
