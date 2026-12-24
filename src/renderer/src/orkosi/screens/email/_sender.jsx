/**
 * _sender.jsx: the "Your address" tab of E-mail › Sending (the website's Sender page): the address and name your
 * e-mails carry, the DNS records that prove the address is yours, where answers go, and the footer of every campaign.
 * Routes: GET/PUT/DELETE /email-marketing/sender, POST …/sender/check, POST …/sender/reply-to/resend,
 * GET/PUT …/sender/details, GET /domain-purchases, POST /domain-purchases/:id/email.
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Columns, Facts, Icon, Load, Panel, Skeleton, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { DnsTable, Note, Pick, Text } from './_parts.jsx';
import { ManagedDns } from './_r2-send-dns.jsx';
import { checkWords, groupBadge, groupsOf, senderState } from './_r2-send-model.js';

const LEVELS = { required: 'required', recommended: 'recommended' };

/** What happens next with an address that is not verified yet. */
function nextLine(identity) {
  const s = identity.verify_state;
  if (!s || s === 'verified') return '';
  if (s === 'expired')
    return 'The DNS records were not found in time, so the request expired and your campaigns go out on your behalf. Choose Request again to ask for the domain anew.';
  return [
    s === 'requested'
      ? 'The sending service could not be asked yet; we try again within the hour.'
      : 'We look for the records on a schedule, so there is no need to press Check again unless you just published them.',
    identity.next_check_at && `Next check ${fmt.time(identity.next_check_at)}.`,
    identity.verify_expires_at && `The request expires on ${fmt.date(identity.verify_expires_at)} if the records are not found.`,
  ]
    .filter(Boolean)
    .join(' ');
}

export function Sender() {
  const { product, role, toast } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const scope = { product_slug: product?.slug };
  const sender = useLoad(() => api.get('/email-marketing/sender', scope), [product?.slug]);
  const details = useLoad(() => api.get('/email-marketing/sender/details'), []);
  const mayChange = role === 'owner' || role === 'admin';

  /** Every change answers the sender as it is now: it is shown without reading again. */
  const act = async (ask, done) => {
    const out = await run(ask, done);
    if (itemOf(out)?.mode) sender.setData(out);
    else if (out) sender.reload(true);
    return out;
  };
  const remove = async (managed) => {
    const yes = await confirm({
      title: 'Remove this sender?',
      body: `Your e-mails leave from an Orkosi address with your name on them until you set another.${
        managed ? ' The DNS records we published for it are removed from the domain too.' : ''
      }`,
      yes: 'Remove sender',
      danger: true,
    });
    if (yes) await act(() => api.del('/email-marketing/sender', scope), 'Sender removed.');
  };

  return (
    <>
      {asking}
      <Load
        state={sender}
        skeleton={
          <div className="ok-stack">
            <Columns wide>
              <Skeleton card height={260} />
              <Skeleton card height={260} />
            </Columns>
            <Skeleton rows={3} cols={4} />
          </div>
        }
      >
        {(body) => {
          const data = itemOf(body) || {};
          const identity = data.identity;
          const [words, tone] = senderState(identity);
          return (
            <div className="ok-stack">
              {!mayChange && <Note tone="info">Only an owner or an admin of the workspace can change the sender.</Note>}
              <Columns wide>
                <Address
                  key={identity?.updated_at || identity?.from_email || 'new'}
                  data={data}
                  mayChange={mayChange}
                  busy={busy}
                  onSave={(form) => act(() => api.put('/email-marketing/sender', form, scope), 'Sender saved.')}
                />
                <Panel
                  title="How it stands"
                  actions={
                    identity &&
                    mayChange && (
                      <>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={busy}
                          onClick={async () => {
                            const out = await act(() => api.post('/email-marketing/sender/check', {}, scope));
                            if (out) toast(checkWords(itemOf(out)?.identity), 'ok');
                          }}
                        >
                          <Icon name="rotate-cw" /> {identity.verify_state === 'expired' ? 'Request again' : 'Check again'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          disabled={busy}
                          onClick={() => remove(identity.dns_managed)}
                        >
                          Remove
                        </button>
                      </>
                    )
                  }
                >
                  <Facts
                    items={[
                      [
                        'State',
                        <Badge key="s" tone={tone}>
                          {words}
                        </Badge>,
                      ],
                      ['E-mails are sent as', data.sends_as],
                      [
                        'Answers go to',
                        data.reply_to
                          ? `${data.reply_to}${data.reply_to === data.reply_to_mailbox ? ' (your Mailbox)' : ''}`
                          : 'Nowhere yet',
                      ],
                      ['Daily limit', data.daily_quota ? `${fmt.num(data.daily_quota)} e-mails` : null],
                      [
                        'Once verified',
                        data.daily_quota_verified && identity?.status !== 'verified'
                          ? `${fmt.num(data.daily_quota_verified)} e-mails a day`
                          : null,
                      ],
                    ]}
                  />
                  {identity && nextLine(identity) && <p className="muted">{nextLine(identity)}</p>}
                  {identity?.free_mail && (
                    <Note tone="warn">
                      An address of a free mail service cannot be verified, so your campaigns go out on your behalf as {data.sends_as}. Use
                      an address of your own domain to send as yourself.
                    </Note>
                  )}
                  {identity?.last_error_code === 'SENDER_DOMAIN_TAKEN' && (
                    <Note tone="warn">
                      Another workspace holds this domain, so your campaigns go out on your behalf as {data.sends_as} until it lets go of
                      it.
                    </Note>
                  )}
                  {identity?.last_error && <Note tone="bad">{identity.last_error}</Note>}
                </Panel>
              </Columns>
              {data.reply_to_waiting && data.reply_to_wanted && (
                <Note
                  tone="warn"
                  title="Reply address waiting for confirmation."
                  action={
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={busy || !mayChange}
                      onClick={() =>
                        act(
                          () => api.post('/email-marketing/sender/reply-to/resend', {}, scope),
                          `The link was sent to ${data.reply_to_wanted}.`,
                        )
                      }
                    >
                      {data.reply_to_link ? 'Send the link again' : 'Send the link'}
                    </button>
                  }
                >
                  {data.reply_to_link
                    ? `We sent a link to ${data.reply_to_wanted}. Replies go there once it is opened.`
                    : `${data.reply_to_wanted} is not confirmed yet. Send the link, then open it from that mailbox.`}
                </Note>
              )}
              {identity && <Records identity={identity} />}
              <Load state={details}>
                {(answer) => (
                  <Footer
                    key={JSON.stringify(itemOf(answer))}
                    details={itemOf(answer) || {}}
                    mayChange={mayChange}
                    busy={busy}
                    onSave={(form) =>
                      run(
                        () => api.put('/email-marketing/sender/details', form),
                        form.postal_address ? 'Sender details saved.' : 'Saved. Campaigns need a postal address to be sent.',
                      ).then((out) => out && details.reload(true))
                    }
                  />
                )}
              </Load>
              {mayChange && (
                <Bought from={identity?.from_email} busy={busy} act={act} confirm={confirm} name={identity?.from_name || product?.name} />
              )}
            </div>
          );
        }}
      </Load>
    </>
  );
}

function Address({ data, mayChange, busy, onSave }) {
  const identity = data.identity || {};
  const { product } = useOrkosi();
  const start = {
    from_email: identity.from_email || '',
    from_name: identity.from_name || product?.name || '',
    reply_to: identity.reply_to || data.reply_to_wanted || '',
  };
  const [form, setForm] = useState(start);
  const set = (key) => (value) => setForm((was) => ({ ...was, [key]: value }));
  const good = /^\S+@\S+\.\S+$/.test(form.from_email.trim()) && form.from_name.trim();
  return (
    <Panel title="Your address">
      <form
        className="ok-form"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({ from_email: form.from_email.trim(), from_name: form.from_name.trim(), reply_to: form.reply_to.trim() || null });
        }}
      >
        <Text
          label="From address"
          type="email"
          hint="An address of your own domain. We show the DNS records that prove it is yours."
          value={form.from_email}
          onChange={set('from_email')}
          disabled={!mayChange}
        />
        <Text
          label="From name"
          hint="What people read as the sender."
          value={form.from_name}
          onChange={set('from_name')}
          disabled={!mayChange}
        />
        <Text
          label="Answers go to"
          type="email"
          hint={
            data.reply_to_mailbox
              ? `Left empty, they land in your Mailbox (${data.reply_to_mailbox}).`
              : 'Left empty, they go to the From address.'
          }
          value={form.reply_to}
          onChange={set('reply_to')}
          disabled={!mayChange}
        />
        <div className="row end">
          <button type="submit" className="btn btn-primary" disabled={!mayChange || busy || !good}>
            Save sender
          </button>
        </div>
      </form>
    </Panel>
  );
}

/**
 * The DNS records: of a domain bought here, the ones we published and why one was left alone; otherwise the groups
 * to publish, each with how many were found. A group with nothing to publish shows only its note; an expired request
 * shows no stale record.
 */
function Records({ identity }) {
  if (identity.dns_managed) return <ManagedDns identity={identity} />;
  return groupsOf(identity).map((group) => {
    const badge = groupBadge(group);
    return (
      <Panel
        key={group.key}
        flush
        title={`${group.title} (${LEVELS[group.level] || 'recommended'})`}
        hint={group.summary}
        actions={badge && <Badge tone={badge.tone}>{badge.words}</Badge>}
      >
        {group.records?.length > 0 && <DnsTable records={group.records} />}
        {group.note && <p className="ok-none muted">{group.note}</p>}
      </Panel>
    );
  });
}

function Footer({ details, mayChange, busy, onSave }) {
  const [address, setAddress] = useState(details.postal_address || '');
  const [language, setLanguage] = useState(details.footer_language || 'en');
  const changed = address.trim() !== (details.postal_address || '') || language !== (details.footer_language || 'en');
  return (
    <Panel
      title="Footer of your campaigns"
      hint="Marketing e-mail must say who sent it and where they can be reached, so a campaign cannot be sent without a postal address."
      actions={
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={!mayChange || busy || !changed}
          onClick={() => onSave({ postal_address: address.trim() || null, footer_language: language })}
        >
          Save footer
        </button>
      }
    >
      <div className="ok-form-row">
        <Text
          label="Postal address"
          rows={3}
          value={address}
          onChange={setAddress}
          maxLength={500}
          disabled={!mayChange}
          placeholder={'Your company name\nStreet and number\nPostcode, city, country'}
          error={address.trim() ? undefined : 'No postal address yet: campaigns cannot be sent or scheduled.'}
        />
        <Pick
          label="Footer language"
          hint="The language of the fixed sentences: why the person gets it, and the unsubscribe link."
          value={language}
          onChange={setLanguage}
          disabled={!mayChange}
          options={(details.languages || [{ code: 'en', label: 'English' }]).map((l) => [l.code, l.label])}
        />
      </div>
    </Panel>
  );
}

/** A domain bought here needs no record copied: one press sets it up for e-mail. */
function Bought({ from, busy, act, confirm, name }) {
  const bought = useLoad(() => api.get('/domain-purchases').catch(() => null), []);
  const rows = listOf(bought.data).filter((d) => d.status === 'registered' && !String(from || '').endsWith(`@${d.domain}`));
  if (!rows.length) return null;
  const use = async (d) => {
    const yes = await confirm({
      title: `Send your e-mails from ${d.domain}?`,
      body: `Your e-mails leave as hello@${d.domain}. We publish the DNS records of the domain ourselves.`,
      yes: 'Use this domain',
    });
    if (yes)
      await act(
        () => api.post(`/domain-purchases/${seg(d.id)}/email`, { from_email: `hello@${d.domain}`, from_name: name || d.domain }),
        'The domain is set up for e-mail.',
      );
  };
  return (
    <Panel title="Your domains" hint="Bought here, so we can publish the e-mail records ourselves." flush>
      <ul className="ok-rows">
        {rows.map((d) => (
          <li key={d.id}>
            <div className="ok-row">
              <Icon name="globe" />
              <span className="ok-row-words">
                <span className="ok-row-title">{d.domain}</span>
              </span>
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => use(d)}>
                Use this domain for e-mail
              </button>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
