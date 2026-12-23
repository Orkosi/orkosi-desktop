/**
 * _channels.jsx — the person's own link to the assistant on Telegram and on WhatsApp, and a Telegram bot of their own.
 * A link waiting for the other app is read again every five seconds until it answers.
 *
 *   GET    /api/notifications/preferences                   data.telegram { status, telegram_username, bot_username … }
 *   POST   /api/notifications/channels/telegram/link        { deep_link, qr_data_url, bot_username, expires_at }
 *   POST   /api/notifications/channels/telegram/test
 *   GET | POST | DELETE /api/messaging/telegram/link        { link, own_bot_enabled }    POST { bot_token } : an own bot
 *   POST   /api/messaging/telegram/link/code
 *   GET | POST | DELETE /api/messaging/whatsapp/link        { link: { status, link_code, connect_url … }, enabled }
 */
import { useEffect, useState } from 'react';
import { call } from '../../../desktop.js';
import { api, itemOf } from '../../api.js';
import { Badge, Copy, Field, Icon, Load, Out, Panel, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { NetworkMark } from '../../NetworkMark.jsx';
import './r2-integ.css';

const WAIT = 5000;

/** What is left until `until`, as "4:05"; '' with no end, 'expired' when it passed. */
function useLeft(until) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!until) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [until]);
  if (!until) return '';
  const left = Math.ceil((new Date(until).getTime() - now) / 1000);
  return left > 0 ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'expired';
}

const State = ({ state, who, waiting }) =>
  state === 'active' ? (
    <Badge tone="ok">{who ? `Connected as ${who}` : 'Connected'}</Badge>
  ) : state === 'pending' ? (
    <Badge tone="warn">{waiting}</Badge>
  ) : (
    <Badge>Not connected</Badge>
  );

const OpenOutside = ({ url, children }) => (
  <button type="button" className="btn btn-primary" onClick={() => call('open:external', url).catch(() => {})}>
    {children} <Icon name="external-link" size={12} />
  </button>
);

const at = (name) => (name ? `@${name}` : '');

export function Telegram() {
  const [issued, setIssued] = useState(null);
  const state = useLoad(() => api.get('/notifications/preferences'), [], { every: issued ? WAIT : 0 });
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const left = useLeft(issued?.expires_at);
  const link = async () => {
    const made = itemOf(await run(() => api.post('/notifications/channels/telegram/link', {})));
    if (made) setIssued(made);
  };
  const end = async () => {
    const yes = await confirm({
      title: 'Disconnect Telegram?',
      body: 'The bot stops answering you and sends you nothing more. You can connect again at any time.',
      yes: 'Disconnect',
      danger: true,
    });
    if (!yes || !(await run(() => api.del('/messaging/telegram/link'), 'Telegram disconnected.'))) return;
    setIssued(null);
    state.reload(true);
  };
  const telegram = itemOf(state.data)?.telegram;
  const connected = telegram?.status === 'active' && telegram?.telegram_chat_bound !== false;
  useEffect(() => {
    if (connected) setIssued(null);
  }, [connected]);
  const bot = issued?.bot_username || telegram?.bot_username;
  const old = left === 'expired';
  return (
    <Panel
      label="Telegram"
      title={
        <span className="r2i-titled">
          <NetworkMark id="telegram" size={16} /> Telegram <Badge>Yours</Badge>
        </span>
      }
      hint={`Chat with your assistant from Telegram, create apps, check your tasks and get the updates you choose in Notifications. Same assistant and history as the web chat${bot ? `, through ${at(bot)}` : ''}.`}
      actions={
        state.data && (
          <State
            state={connected ? 'active' : issued && !old ? 'pending' : 'none'}
            who={at(telegram?.telegram_username)}
            waiting="Waiting for Telegram"
          />
        )
      }
    >
      {asking}
      <Load state={state}>
        {() =>
          connected ? (
            <div className="row">
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => run(() => api.post('/notifications/channels/telegram/test', {}), 'Test message sent. Check Telegram.')}
              >
                Send test
              </button>
              {bot && <Out href={`https://t.me/${bot}`}>Open {at(bot)}</Out>}
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={end}>
                Disconnect
              </button>
            </div>
          ) : issued ? (
            <div className="row">
              {issued.qr_data_url && !old && (
                <img className="in-qr" src={issued.qr_data_url} alt={`QR code that opens ${at(bot)} in Telegram`} />
              )}
              <div className="ok-stack">
                <p className="muted">
                  {old
                    ? 'This link has expired. Create a new one.'
                    : `Open the bot and tap Start. Scan the code on your phone, or use the button on this computer. The link works once and expires in ${left}.`}
                </p>
                <div className="row">
                  {!old && issued.deep_link && <OpenOutside url={issued.deep_link}>Open {at(bot)}</OpenOutside>}
                  <button type="button" className="btn btn-ghost" disabled={busy} onClick={link}>
                    New link
                  </button>
                  {!old && (
                    <button type="button" className="btn btn-ghost" onClick={() => state.reload(true)}>
                      I am done, look again
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="row">
              <button type="button" className="btn btn-primary" disabled={busy} onClick={link}>
                Connect Telegram
              </button>
            </div>
          )
        }
      </Load>
    </Panel>
  );
}

export function WhatsApp() {
  const [waiting, setWaiting] = useState(false);
  const state = useLoad(() => api.get('/messaging/whatsapp/link'), [], { every: waiting ? WAIT : 0 });
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const { link, enabled } = itemOf(state.data) || {};
  const pending = link?.status === 'pending' && Boolean(link.link_code);
  const left = useLeft(pending ? link.link_code_expires_at : null);
  useEffect(() => setWaiting(pending), [pending]);
  // off and nothing linked: there is no WhatsApp for this account yet, as on the website
  if (state.data && !enabled && !link) return null;
  const digits = String(link?.wa_id || '').replace(/\D/g, '');
  const connected = link?.status === 'active';
  const old = left === 'expired';
  const make = async () => {
    if (await run(() => api.post('/messaging/whatsapp/link', {}))) state.reload(true);
  };
  const end = async () => {
    const yes = await confirm({
      title: 'Disconnect WhatsApp?',
      body: 'Messages from your number are no longer answered. You can connect again at any time.',
      yes: 'Disconnect',
      danger: true,
    });
    if (yes && (await run(() => api.del('/messaging/whatsapp/link'), 'WhatsApp disconnected.'))) state.reload(true);
  };
  return (
    <Panel
      label="WhatsApp"
      title={
        <span className="r2i-titled">
          <NetworkMark id="whatsapp" size={16} /> WhatsApp <Badge>Yours</Badge>
        </span>
      }
      hint="The same assistant, commands and history as Telegram and the web chat, from WhatsApp. Link your number once with a code; messages you send are answered in the chat."
      actions={
        state.data && (
          <State
            state={connected ? 'active' : pending && !old ? 'pending' : 'none'}
            who={link?.profile_name}
            waiting="Waiting for WhatsApp"
          />
        )
      }
    >
      {asking}
      <Load state={state}>
        {() => (
          <>
            {pending && (
              <>
                <p className="muted">
                  {old
                    ? 'This code has expired. Create a new one.'
                    : `Send the code to our WhatsApp number, or open the chat with it written for you. The code works once and expires in ${left}.`}
                </p>
                {!old && <strong className="mono in-code">{link.link_code}</strong>}
              </>
            )}
            <div className="row">
              {pending && !old && link.connect_url && <OpenOutside url={link.connect_url}>Open WhatsApp</OpenOutside>}
              {!connected && enabled && (
                <button type="button" className={`btn ${pending ? 'btn-ghost' : 'btn-primary'}`} disabled={busy} onClick={make}>
                  {pending ? 'New code' : 'Connect WhatsApp'}
                </button>
              )}
              {connected && digits && <span className="muted">Number ending in {digits.slice(-4)}</span>}
              {connected && (
                <button type="button" className="btn" disabled={busy} onClick={end}>
                  Disconnect
                </button>
              )}
            </div>
          </>
        )}
      </Load>
    </Panel>
  );
}

const TOKEN = /^\d+:[A-Za-z0-9_-]{30,}$/;

/** A bot the person made with @BotFather, where the workspace may have one. */
export function OwnBot() {
  const [waiting, setWaiting] = useState(false);
  const state = useLoad(() => api.get('/messaging/telegram/link'), [], { every: waiting ? WAIT : 0 });
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [token, setToken] = useState('');
  const body = itemOf(state.data);
  const link = body?.link?.bot_kind === 'platform' ? null : body?.link;
  const active = Boolean(link && (link.status === 'active' || link.telegram_chat_id || link.telegram_chat_bound));
  const pending = Boolean(link) && !active;
  const left = useLeft(pending ? link.link_code_expires_at : null);
  useEffect(() => setWaiting(pending), [pending]);
  // the shared bot is the Telegram panel's business; without the setting there is no own bot to speak of
  if (!body?.own_bot_enabled || (body.link && !link)) return null;
  const old = left === 'expired';
  const wrong = token.trim() && !TOKEN.test(token.trim());
  const connect = async (event) => {
    event.preventDefault();
    if (
      !(await run(
        () => api.post('/messaging/telegram/link', { bot_token: token.trim() }),
        'Bot verified. Send /start with the code to finish.',
      ))
    )
      return;
    setToken('');
    state.reload(true);
  };
  const end = async () => {
    const yes = await confirm({
      title: 'Disconnect your bot?',
      body: 'The webhook is removed and the stored token is wiped. Your conversation history stays in Orkosi; you can connect a bot again at any time.',
      yes: 'Disconnect',
      danger: true,
    });
    if (yes && (await run(() => api.del('/messaging/telegram/link'), 'Telegram bot disconnected.'))) state.reload(true);
  };
  return (
    <Panel
      label="Your own bot"
      title={
        <span className="r2i-titled">
          <NetworkMark id="telegram" size={16} /> Your own bot <Badge>The workspace’s</Badge>
        </span>
      }
      hint="Use a bot you created in @BotFather instead of the shared bot. Same assistant, your bot name and picture."
      actions={
        link && (
          <State state={active ? 'active' : old ? 'none' : 'pending'} who={at(link.telegram_username)} waiting="Waiting for Telegram" />
        )
      }
    >
      {asking}
      {!link && (
        <>
          <ol className="in-steps">
            <li>Open @BotFather in Telegram, send /newbot, and copy the token it gives you.</li>
            <li>Paste the token below. It is checked with Telegram, stored encrypted and never shown again.</li>
            <li>Open your new bot in Telegram and send /start followed by the one-time code shown here.</li>
          </ol>
          <form className="ok-form" onSubmit={connect}>
            <Field
              label="Telegram bot token"
              hint="Only you can talk to this bot: the first chat that sends /start with your code is bound, every other chat is ignored."
              error={
                wrong && 'That does not look like a bot token. It should be digits, a colon, then at least 30 letters, numbers, _ or -.'
              }
            >
              <input
                className="input"
                name="bot-token"
                type="password"
                autoComplete="off"
                value={token}
                onChange={(e) => setToken(e.target.value)}
              />
            </Field>
            <div className="row">
              <button type="submit" className="btn btn-primary" disabled={busy || !token.trim() || wrong}>
                Connect
              </button>
            </div>
          </form>
        </>
      )}
      {pending && (
        <>
          <p className="muted">
            {old
              ? 'This code has expired. Generate a new one.'
              : `Open ${at(link.bot_username) || 'your bot'} in Telegram and tap Start, or send this command. It expires in ${left || 'a few minutes'}.`}
          </p>
          {!old && link.link_code && <strong className="mono in-code">/start {link.link_code}</strong>}
        </>
      )}
      {active && (
        <span className="muted">Commands: /new, /status, /credits, /tasks, /deploy, /analytics, /tickets, /ticket, /human, /help.</span>
      )}
      {link && (
        <div className="row">
          {pending && !old && link.link_code && <Copy text={`/start ${link.link_code}`} label="Copy command" />}
          {pending && (
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              onClick={async () => {
                if (await run(() => api.post('/messaging/telegram/link/code', {}), 'New link code generated.')) state.reload(true);
              }}
            >
              New code
            </button>
          )}
          {link.bot_username && <Out href={`https://t.me/${link.bot_username}`}>Open {at(link.bot_username)}</Out>}
          <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={end}>
            {pending ? 'Cancel' : 'Disconnect'}
          </button>
        </div>
      )}
    </Panel>
  );
}
