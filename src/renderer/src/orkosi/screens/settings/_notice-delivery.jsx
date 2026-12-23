/**
 * _notice-delivery.jsx — where a question of a task finds the person, when routine notices are sent, and the channels.
 * Routes: GET and PUT /notifications/need-reach, PUT /notifications/preferences/digest,
 * POST /notifications/preferences/preset, POST /notifications/channels/email, DELETE /notifications/channels/:channel.
 */
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Load, Panel, Toggle, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { HOURS, reachWords } from './_notice-words.js';
import { Pick, Setting, timeZone } from './_parts.jsx';

export function Questions() {
  const { go } = useOrkosi();
  const { run, busy } = useAct();
  const state = useLoad(() => api.get('/notifications/need-reach').then(itemOf), []);
  const turn = async (c, on) => {
    const out = await run(
      () => api.put('/notifications/need-reach', { channel: c.channel, on }),
      on ? `Questions reach you on ${c.label}.` : `No more questions on ${c.label}.`,
    );
    if (out !== undefined) state.setData(itemOf(out));
  };
  return (
    <Panel title="Questions for you" hint={state.data?.line || 'Where a task that needs your answer finds you.'}>
      <Load state={state}>
        {(doc) =>
          (doc.channels || []).map((c) => (
            <Setting key={c.channel} label={c.label} hint={reachWords(c)}>
              {!c.connected && c.available !== false && ['telegram', 'whatsapp'].includes(c.channel) && (
                <button type="button" className="btn btn-sm" onClick={() => go('settings:channels')}>
                  Connect
                </button>
              )}
              {c.locked ? (
                <Badge tone="ok">Always on</Badge>
              ) : (
                c.connected && <Toggle checked={c.on} disabled={busy} label="On" onChange={(on) => turn(c, on)} />
              )}
            </Setting>
          ))
        }
      </Load>
    </Panel>
  );
}

const EMAIL_DIGEST = [
  ['none', 'Instantly'],
  ['daily', 'Daily digest'],
  ['weekly', 'Weekly digest'],
];
const TELEGRAM_DIGEST = [
  ['immediate', 'As they happen'],
  ['hourly', 'Hourly digest'],
  ['daily', 'Daily digest'],
];

export function Delivery({ doc, onSaved }) {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const d = doc.digest || {};
  const save = async (patch) => {
    const out = await run(
      () => api.put('/notifications/preferences/digest', { timezone: timeZone(), ...patch }).then(() => true),
      'The delivery is saved.',
    );
    if (out) onSaved();
  };
  const digest = d.digest || 'none';
  const hour = d.digest_hour ?? 9;
  const preset = async (name) => {
    const yes = await confirm({
      title: name === 'essentials' ? 'Only the essentials on Telegram?' : 'Everything on Telegram again?',
      body:
        name === 'essentials'
          ? 'Telegram carries only what needs you or costs you. Your rules for all products are changed to match.'
          : 'Your Telegram rules for all products go back to the defaults.',
      yes: name === 'essentials' ? 'Essentials only' : 'Everything',
    });
    if (
      yes &&
      (await run(
        () => api.post('/notifications/preferences/preset', { preset: name }).then(() => true),
        'Your Telegram rules are changed.',
      ))
    )
      onSaved();
  };
  return (
    <Panel
      title="Delivery"
      hint="When routine notices are sent, for every rule left on Default. Questions, failures, billing and security never wait."
    >
      {asking}
      <Setting label="E-mail" hint="Routine e-mails one by one, or together.">
        <Pick
          value={digest}
          options={EMAIL_DIGEST}
          label="E-mail digest"
          disabled={busy}
          onChange={(v) => save({ digest: v, digest_hour: hour })}
        />
        {digest !== 'none' && (
          <Pick
            value={String(hour)}
            options={HOURS}
            label="Hour of the digest"
            disabled={busy}
            onChange={(v) => save({ digest, digest_hour: Number(v) })}
          />
        )}
      </Setting>
      <Setting label="Telegram" hint="Routine messages one by one, or together.">
        <Pick
          value={d.telegram_digest || 'hourly'}
          options={TELEGRAM_DIGEST}
          label="Telegram digest"
          disabled={busy}
          onChange={(v) => save({ telegram_digest: v })}
        />
      </Setting>
      <Setting label="Quiet hours" hint="Nothing routine on Telegram between these hours; it waits for the morning.">
        {d.quiet_hours_enabled !== false && (
          <>
            <Pick
              value={String(d.quiet_start ?? 22)}
              options={HOURS}
              label="Quiet from"
              disabled={busy}
              onChange={(v) => save({ quiet_start: Number(v) })}
            />
            <span className="muted">to</span>
            <Pick
              value={String(d.quiet_end ?? 8)}
              options={HOURS}
              label="Quiet until"
              disabled={busy}
              onChange={(v) => save({ quiet_end: Number(v) })}
            />
          </>
        )}
        <Toggle checked={d.quiet_hours_enabled !== false} disabled={busy} label="On" onChange={(on) => save({ quiet_hours_enabled: on })} />
      </Setting>
      <Setting label="Set Telegram in one press" hint="Writes your rules for all products, so you see above what changed.">
        <button type="button" className="btn btn-sm" disabled={busy} onClick={() => preset('essentials')}>
          Essentials only
        </button>
        <button type="button" className="btn btn-sm" disabled={busy} onClick={() => preset('everything')}>
          Everything
        </button>
      </Setting>
    </Panel>
  );
}

export function Channels({ doc, onSaved }) {
  const { go, toast } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const email = (doc.channels || []).find((c) => c.channel === 'email');
  const telegram = (doc.channels || []).find((c) => c.channel === 'telegram');
  const stop = async (channel, name) => {
    const yes = await confirm({
      title: `Stop ${name} notifications?`,
      body:
        channel === 'email'
          ? 'Account and billing e-mails still arrive.'
          : 'Orkosi sends you nothing on Telegram until you connect it again.',
      yes: 'Stop',
      danger: true,
    });
    if (yes && (await run(() => api.del(`/notifications/channels/${channel}`).then(() => true), `${name} notifications are stopped.`)))
      onSaved();
  };
  const start = async () => {
    const out = itemOf(await run(() => api.post('/notifications/channels/email', {})));
    if (!out) return;
    toast(
      out.verified
        ? `E-mail notifications go to ${out.email}.`
        : 'Verify your account e-mail address first. The channel turns on by itself after that.',
      out.verified ? 'ok' : 'error',
    );
    onSaved();
  };
  return (
    <Panel title="Channels">
      {asking}
      <Setting
        label="E-mail"
        hint={`Sent to your account address${email?.config?.address ? ` (${email.config.address})` : ''}. Account and billing e-mails always arrive.`}
      >
        {email && <Badge tone={email.verified ? 'ok' : 'warn'}>{email.verified ? 'On' : 'Verify your e-mail first'}</Badge>}
        {email ? (
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => stop('email', 'E-mail')}>
            Stop e-mail
          </button>
        ) : (
          <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={start}>
            Turn on e-mail
          </button>
        )}
      </Setting>
      <Setting label="Telegram" hint="From the Orkosi bot. It is connected once, on the Channels page.">
        {telegram ? (
          <>
            <Badge tone={telegram.verified ? 'ok' : 'warn'}>{telegram.verified ? 'Connected' : 'Waiting for you in Telegram'}</Badge>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => stop('telegram', 'Telegram')}>
              Stop Telegram
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-sm" onClick={() => go('settings:channels')}>
            Connect Telegram
          </button>
        )}
      </Setting>
    </Panel>
  );
}
