/**
 * install.jsx — Install on your website: one tag for a website that is not hosted on Orkosi, the websites allowed to
 * use it, what each part of it does (_install-parts.jsx), and the secret that signs the website's own users.
 *
 *   GET    /api/customer-apps/:appId/embed                    { tag, sites, sites_limit, platforms, settings, parts }
 *   POST   …/embed/sites { host, platform }                   DELETE …/embed/sites/:id
 *   PATCH  …/embed/settings { identity_required?, consent?, signup?, contact? }
 *   POST   …/embed/identity-secret { rotate? }                { secret, created }
 *   PATCH  …/widgets/messenger { enabled?, settings? }        the chat button
 */
import { useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import {
  Badge,
  Columns,
  Copy,
  Empty,
  Field,
  Load,
  Meter,
  Page,
  Panel,
  Skeleton,
  Stats,
  Toggle,
  fmt,
  useAct,
  useConfirm,
  useLoad,
} from '../../kit.jsx';
import { Note, Snippet, WithApp, useApp } from './_app.jsx';
import { Parts } from './_install-parts.jsx';
import { guideFor, identityExample, platformOptions, siteState, sitesRoom } from './_install-words.js';
import { sitesFigures } from './_r2-integ-catalogue.js';
import './integrations.css';
import './r2-integ.css';

/** The figures of the tag: websites where it was seen, websites waiting, room left, parts switched on. */
function Figures({ embed }) {
  const f = sitesFigures(embed);
  return (
    <div className="ok-stack r2i-figures">
      <Stats
        items={[
          {
            label: 'Tag seen on',
            value: `${f.seen} of ${f.total}`,
            hint: f.total ? (f.waiting ? `${f.waiting} waiting` : 'every website') : 'no website yet',
            tone: f.total && !f.waiting ? 'ok' : undefined,
          },
          {
            label: 'Room for websites',
            value: f.limit === null ? 'Not said' : fmt.num(f.left),
            hint: f.limit === null ? 'the server gave no limit' : `of ${fmt.num(f.limit)} in all`,
          },
          { label: 'Parts on', value: `${f.partsOn} of ${f.parts}`, hint: 'analytics, chat, sign-up, contact' },
        ]}
      />
      {f.limit !== null && <Meter value={f.total} of={f.limit} />}
    </div>
  );
}

const SAVED = 'Saved. Your website shows the change within 15 minutes.';

function Tag({ embed, platform, onPlatform }) {
  return (
    <Panel
      title="The tag"
      hint="One line, once, on every page. It carries analytics, the chat, the blog, the sign-up form and the cookie notice; what each one does is set below, and never needs the tag pasted again."
    >
      <Snippet text={embed.tag.snippet} label="Copy the tag" />
      <Field label="Your website is built with">
        <select className="input" name="platform" value={platform} onChange={(e) => onPlatform(e.target.value)}>
          {platformOptions(embed.platforms).map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </Field>
      <ol className="in-steps">
        {guideFor(platform).steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </Panel>
  );
}

function Sites({ base, embed, platform, reload }) {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [host, setHost] = useState('');
  const room = sitesRoom(embed.sites.length, embed.sites_limit);
  const add = async (event) => {
    event.preventDefault();
    const site = itemOf(
      await run(() => api.post(`${base}/embed/sites`, { host: host.trim(), platform }), 'This website may now use the tag.'),
    );
    if (!site) return;
    setHost('');
    reload(true);
  };
  const remove = async (site) => {
    const yes = await confirm({
      title: `Remove ${site.host}?`,
      body: 'The tag stops working there: no visits, chats or sign-ups come from it until you add it again.',
      yes: 'Remove',
      danger: true,
    });
    if (yes && (await run(() => api.del(`${base}/embed/sites/${seg(site.id)}`), `${site.host} no longer uses the tag.`))) reload(true);
  };
  return (
    <Panel
      title="Websites"
      hint={`Only the websites listed here may use the tag, so nobody else can send visits or messages into this product. ${room.text}.`}
      actions={
        embed.sites.length > 0 && (
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => reload()}>
            Check again
          </button>
        )
      }
    >
      {asking}
      {embed.sites.length === 0 && (
        <Empty icon="globe" title="No website yet">
          Add the address of the site you paste the tag on.
        </Empty>
      )}
      {embed.sites.map((site) => {
        const state = siteState(site);
        return (
          <div key={site.id} className="in-split in-line">
            <div>
              <div className="row">
                <strong>{site.host}</strong> <Badge tone={state.tone}>{state.label}</Badge>
              </div>
              <span className="muted">
                {guideFor(site.platform).label}
                {site.last_seen_at && `, tag last seen ${fmt.time(site.last_seen_at)}`}
              </span>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              aria-label={`Remove ${site.host}`}
              disabled={busy}
              onClick={() => remove(site)}
            >
              Remove
            </button>
          </div>
        );
      })}
      {room.full ? (
        <p className="muted">This is as many websites as one product can have. Remove one to add another.</p>
      ) : (
        <form className="ok-form-row" onSubmit={add}>
          <Field label="Website address">
            <input
              className="input"
              name="host"
              placeholder="yourwebsite.com"
              maxLength={2048}
              value={host}
              onChange={(e) => setHost(e.target.value)}
            />
          </Field>
          <button type="submit" className="btn btn-primary in-beside" disabled={busy || host.trim().length < 3}>
            Add the website
          </button>
        </form>
      )}
    </Panel>
  );
}

function Identity({ base, identity, busy, onSave, reload }) {
  const { run, busy: working } = useAct();
  const [confirm, asking] = useConfirm();
  const [secret, setSecret] = useState('');
  const ask = async (rotate) => {
    const out = itemOf(
      await run(
        () => api.post(`${base}/embed/identity-secret`, rotate ? { rotate } : {}),
        rotate ? 'New secret created. The old one no longer signs anyone in.' : '',
      ),
    );
    if (!out?.secret) return;
    setSecret(out.secret);
    reload(true);
  };
  const replace = async () => {
    const yes = await confirm({
      title: 'Replace the secret?',
      body: 'Ids signed with the current secret stop being accepted within a minute. Put the new secret on your server straight after.',
      yes: 'Replace the secret',
      danger: true,
    });
    if (yes) ask(true);
  };
  return (
    <Panel
      title="Signed-in users"
      hint="Only when your website has accounts. Tell the tag who is signed in and their chats and visits carry their name. Your server signs each user's id, so nobody can pretend to be another user."
    >
      {asking}
      {secret && (
        <>
          <Snippet title="How to sign a user's id on your server" text={identityExample(secret)} label="Copy the example" />
          <Note tone="warn" icon="lock-keyhole">
            Keep the secret on your server. Never put it in the page: anyone who has it can sign any id.
          </Note>
        </>
      )}
      <div className="row">
        {secret ? (
          <>
            <Copy text={secret} label="Copy the secret" />
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setSecret('')}>
              Hide the secret
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-sm" disabled={working} onClick={() => ask(false)}>
            {identity.configured ? 'Show the secret' : 'Create the secret'}
          </button>
        )}
        {identity.configured && (
          <button type="button" className="btn btn-sm btn-ghost" disabled={working} onClick={replace}>
            Replace the secret
          </button>
        )}
      </div>
      {identity.configured && (
        <Toggle
          label="Accept signed ids only"
          hint="Switch it on once every page signs. A user whose id is not signed is then treated as a visitor."
          checked={identity.required}
          disabled={busy}
          onChange={(on) => onSave({ identity_required: on })}
        />
      )}
    </Panel>
  );
}

function Install({ base }) {
  const state = useLoad(() => api.get(`${base}/embed`), [base]);
  const { run, busy } = useAct();
  const [platform, setPlatform] = useState('');
  const { reload } = state;
  const saved = async (ask) => {
    const out = await run(ask, SAVED);
    if (out) reload(true);
    return Boolean(out);
  };
  const save = (body) => saved(() => api.patch(`${base}/embed/settings`, body));
  const saveChat = (body) => saved(() => api.patch(`${base}/widgets/messenger`, body));
  return (
    <Load
      state={state}
      skeleton={
        <div className="ok-stack">
          <Skeleton tiles={3} />
          <Skeleton card />
        </div>
      }
    >
      {(body) => {
        const embed = itemOf(body);
        const chosen = platform || embed.sites?.[0]?.platform || embed.platforms?.[0] || 'other';
        const own = { base, embed: { ...embed, sites: embed.sites || [] }, platform: chosen, busy, reload };
        return (
          <>
            <Figures embed={own.embed} />
            <Columns>
              <Tag {...own} onPlatform={setPlatform} />
              <Sites {...own} />
            </Columns>
            <Parts embed={embed} busy={busy} onSave={save} onSaveChat={saveChat} />
            <Identity {...own} identity={embed.settings.identity} onSave={save} />
          </>
        );
      }}
    </Load>
  );
}

export default function InstallPage() {
  const app = useApp();
  return (
    <Page title="Install on your website" hint="Your site lives somewhere else? One line on it brings what this product has.">
      <WithApp app={app} none="The tag is made when the product has its app.">
        <Install base={app.base} />
      </WithApp>
    </Page>
  );
}
