/**
 * _social-compose.jsx: writing a post for the connected networks: write once, publish to many. This file holds the
 * state of the post being written and lays out its parts; each part is its own file:
 *
 *   _social-compose-networks.jsx   the networks it goes to (their marks), live counters, a different text or media
 *                                  for one network, the preview of the post as each network gets it
 *   _social-compose-media.jsx      upload, a public address or the product's library; alt text and order
 *   _social-compose-thread.jsx     follow-up parts and a first comment, each with its wait
 *   _social-compose-options.jsx    what the post asks of each network, tags, short links
 *   _social-compose-plugs.jsx      a comment or a repost that follows once the post does well (saved after the post)
 *   _social-compose-plan.jsx       draft / a time / the next posting time (shown live), repeat, approval
 *
 * The rules (what each network receives, the body sent) are in _social-platforms.js, _social-planning.js and
 * _social-compose-rules.js. Routes (`/marketing/social`): POST /posts, PATCH /posts/:id, POST /posts/:id/publish,
 * POST /posts/generate, GET /capabilities, GET /signatures, GET /account-sets, POST /plugs; GET /marketing/prices.
 * A post that needs approval is never published right away: it is kept and goes out once approved.
 */
import { useState } from 'react';
import { NetworkMark } from '../../NetworkMark.jsx';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Empty, Field, Icon, Panel, Skeleton, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { FormModal, Pick, localInput } from './_parts.jsx';
import { AccountPicks, NetworkChips, NetworkText, Preview } from './_social-compose-networks.jsx';
import { MediaField } from './_social-compose-media.jsx';
import { Thread } from './_social-compose-thread.jsx';
import { NetworkOptions, ShortenLinks, Tags } from './_social-compose-options.jsx';
import { Plugs } from './_social-compose-plugs.jsx';
import { Plan, useNextSlot } from './_social-compose-plan.jsx';
import { mediaIssues, platformLabel } from './_social-platforms.js';
import {
  TIMING,
  accountIdsForPlatforms,
  applyAccountSet,
  buildPostBody,
  draftFromPost,
  mediaForNetwork,
  networkCount,
  partProblems,
  previewNetwork,
  publishOutcome,
  signatureBodyFor,
} from './_social-planning.js';
import { attachPlugs, plugWarning, refusalWords } from './_social-compose-rules.js';
import './social-compose.css';

export const SOCIAL = '/marketing/social';
const EMPTY = {
  content: '',
  link: '',
  hashtags: '',
  media: [],
  parts: [],
  firstComment: '',
  firstCommentDelay: 0,
  showFirstComment: false,
  plugs: [],
  overrides: {},
  mediaOverrides: {},
  signature: '',
  pinnedAccountIds: [],
  timing: TIMING.DRAFT,
  when: '',
  repeatDays: '',
  repeatUntil: '',
  needsApproval: false,
  tagIds: [],
  networkOptions: {},
};
const SUBMIT = {
  [TIMING.DRAFT]: ['Save draft', 'save'],
  [TIMING.SCHEDULE]: ['Schedule', 'calendar-clock'],
  [TIMING.QUEUE]: ['Add to queue', 'list-ordered'],
};
const tagsOf = (text) =>
  String(text || '')
    .split(/[\s,]+/)
    .map((h) => h.replace(/^#/, ''))
    .filter(Boolean);

/** The composer's state when it opens: a post being changed, a day of the calendar, or nothing yet. */
function startOf(post, day) {
  if (post) {
    const from = draftFromPost(post);
    return {
      ...EMPTY,
      ...from,
      hashtags: (from.hashtags || []).join(' '),
      showFirstComment: Boolean(from.firstComment),
      pinnedAccountIds: (post.targets || []).map((t) => Number(t.account_id)).filter(Boolean),
      timing: post.scheduled_at ? TIMING.SCHEDULE : TIMING.DRAFT,
      when: post.scheduled_at ? localInput(post.scheduled_at) : '',
    };
  }
  // (the calendar gives a day, or a day with the hour pressed on its hour grid: `yyyy-mm-dd` or `yyyy-mm-ddThh:mm`)
  if (day) return { ...EMPTY, timing: TIMING.SCHEDULE, when: day.length > 10 ? day.slice(0, 16) : `${day}T10:00` };
  return EMPTY;
}

/**
 * @param {{ accounts: object[], platforms: object[], post?: object, day?: string, onDone: (post: any) => void, onConnect: () => void, onSettings?: () => void }} props
 * `platforms` is the server's catalogue (GET /platforms); `onSettings`, when the host gives it, opens the posting times.
 */
export function Compose({ accounts, platforms: catalogue, post, day, onDone, onConnect, onSettings }) {
  const { product, toast } = useOrkosi();
  const active = accounts.filter((a) => a.status === 'active');
  const connectedIds = [...new Set(active.map((a) => a.platform))];
  const labelOf = (id) => catalogue.find((p) => p.id === id)?.label || platformLabel(id);
  const connected = connectedIds.map((id) => ({ id, label: labelOf(id) }));
  const offered = catalogue.filter((p) => !connectedIds.includes(p.id) && !p.soon_reason && !p.awaiting_review && p.configured !== false);
  const [draft, setDraft] = useState(() => startOf(post, day));
  const [selected, setSelected] = useState(() => {
    const named = (post?.targets || []).map((t) => t.platform).filter((id) => connectedIds.includes(id));
    return named.length ? [...new Set(named)] : connectedIds;
  });
  const [uploading, setUploading] = useState(0);
  const [writing, setWriting] = useState(false);
  const [ideas, setIdeas] = useState([]);
  const [setNote, setSetNote] = useState('');
  const [refusal, setRefusal] = useState('');
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const set = (key) => (value) => setDraft((cur) => ({ ...cur, [key]: typeof value === 'function' ? value(cur[key]) : value }));
  const onBusy = (delta) => setUploading((n) => Math.max(0, n + delta));

  // each of these is help, not a gate: when one cannot be read the composer still posts, and the server checks
  const caps = useLoad(() => api.get(`${SOCIAL}/capabilities`), []);
  const signatures = useLoad(() => api.get(`${SOCIAL}/signatures`, { product: product.slug }), [product.slug]);
  const sets = useLoad(() => api.get(`${SOCIAL}/account-sets`, { product: product.slug }), [product.slug]);
  const prices = useLoad(() => api.get('/marketing/prices'), []);
  const capabilities = itemOf(caps.data);
  const platforms = selected.filter((id) => connectedIds.includes(id));

  const accountIds = accountIdsForPlatforms(active, platforms, draft.pinnedAccountIds);
  const accountIdsOf = (id) => {
    const own = active.filter((a) => a.platform === id).map((a) => Number(a.id));
    const pinned = own.filter((n) => draft.pinnedAccountIds.includes(n));
    return pinned.length ? pinned : own.slice(0, 1);
  };
  const accountOf = (id) => active.find((a) => Number(a.id) === accountIdsOf(id)[0]) || null;
  const signatureFor = (id) => signatureBodyFor(listOf(signatures.data), draft.signature, accountIdsOf(id));
  const shape = { content: draft.content, link_url: draft.link, hashtags: tagsOf(draft.hashtags) };
  const overLimit = platforms.some(
    (id) => networkCount(shape, id, { override: draft.overrides[id], signature: signatureFor(id), catalogue }).over,
  );
  const issues = platforms.flatMap((id) =>
    mediaIssues(id, mediaForNetwork(draft.media, draft.mediaOverrides, id), catalogue).map((m) => `${labelOf(id)} ${m}.`),
  );
  const threadBlocked =
    partProblems(draft.firstComment, platforms, capabilities).length > 0 ||
    draft.parts.some((p) => partProblems(p.text, platforms, capabilities).length > 0);
  const repeatBlocked =
    draft.repeatDays !== '' &&
    draft.timing !== TIMING.DRAFT &&
    !(Number.isInteger(Number(draft.repeatDays)) && Number(draft.repeatDays) >= 1);
  const queue = useNextSlot({
    enabled: draft.timing === TIMING.QUEUE && platforms.length > 0,
    accountIds: accountIds || platforms.flatMap(accountIdsOf),
    excludePostId: post?.id,
  });
  const price = listOf(prices.data).find((p) => p.key === 'social.publish')?.usd;
  const cost = price > 0 ? ` It costs ${fmt.money(Math.round(price * 100 * Math.max(1, platforms.length)), 'USD')} in credits.` : '';
  const names = platforms.map(labelOf).join(', ');

  const hasBody = draft.content.trim().length > 0 || draft.media.length > 0;
  const ready = hasBody && platforms.length > 0 && !overLimit && !issues.length && !threadBlocked && !repeatBlocked && uploading === 0;
  const canSave =
    ready &&
    (draft.timing !== TIMING.SCHEDULE || Boolean(draft.when)) &&
    (draft.timing !== TIMING.QUEUE || Boolean(itemOf(queue.data) && !queue.error && !queue.loading));
  const canPublishNow = ready && draft.timing === TIMING.DRAFT && !draft.needsApproval;
  const [submitLabel, submitIcon] = SUBMIT[draft.timing] || SUBMIT[TIMING.DRAFT];

  const save = async (timing) => {
    const words = {
      [TIMING.NOW]: { title: 'Publish it now?', body: `It goes to ${names} right away, for everyone to see.${cost}`, yes: 'Publish now' },
      [TIMING.QUEUE]: {
        title: 'Add it to the queue?',
        body: `It goes out at your next free posting time, to ${names}.${cost}`,
        yes: 'Add to queue',
      },
      [TIMING.SCHEDULE]: { title: 'Schedule it?', body: `It goes to ${names} on ${fmt.time(draft.when)}.${cost}`, yes: 'Schedule' },
    }[timing];
    if (words && !(await confirm(words))) return;
    setRefusal('');
    // "Publish now" sends the post as it is: a repeat set up for a schedule does not ride along unseen
    const body = buildPostBody({
      ...draft,
      hashtags: tagsOf(draft.hashtags),
      timing,
      repeatDays: timing === TIMING.NOW ? '' : draft.repeatDays,
      platforms,
      accountIds,
      productSlug: product.slug,
    });
    const out = await run(async () => {
      try {
        if (!post) return await api.post(`${SOCIAL}/posts`, body);
        const { publish_now: now, ...rest } = body;
        const saved = await api.patch(`${SOCIAL}/posts/${post.id}`, {
          ...rest,
          ...(timing === TIMING.DRAFT ? { scheduled_at: null } : {}),
        });
        return now ? await api.post(`${SOCIAL}/posts/${post.id}/publish`) : saved;
      } catch (err) {
        // the refusal stays on the screen under the post, in the composer's words, with the step that follows
        const words = refusalWords(err);
        setRefusal(words);
        throw new Error(words, { cause: err });
      }
    });
    if (!out) return;
    const created = itemOf(out);
    // the plugs written with the post are saved now that it exists; one that is refused is said, not lost
    const refused = await attachPlugs(
      created?.id,
      draft.plugs.filter((p) => platforms.includes(p.platform)),
      (b) => api.post(`${SOCIAL}/plugs`, b),
    );
    const outcome = body.publish_now && Array.isArray(created?.targets) ? publishOutcome(created.targets) : null;
    const said = [
      outcome
        ? outcome.ok
          ? 'Published.'
          : outcome.lines.join(' ')
        : { [TIMING.DRAFT]: 'Draft saved.', [TIMING.QUEUE]: 'Added to the queue.', [TIMING.SCHEDULE]: 'Scheduled.' }[timing],
      draft.needsApproval ? 'It waits for approval before it goes out.' : '',
      plugWarning(refused) || '',
    ]
      .filter(Boolean)
      .join(' ');
    toast(said, outcome && !outcome.ok ? undefined : 'ok');
    onDone(created);
  };

  const pickSet = (id) => {
    const picked = listOf(sets.data).find((s) => String(s.id) === id);
    if (!picked) return;
    const out = applyAccountSet(picked, accounts, draft.content);
    setSelected(out.platforms);
    setDraft((cur) => ({ ...cur, content: out.content, pinnedAccountIds: out.accountIds }));
    setSetNote(
      out.missing
        ? `"${picked.name}" applied. ${out.missing} of its accounts ${out.missing === 1 ? 'is' : 'are'} no longer connected.`
        : `"${picked.name}" applied.`,
    );
  };

  if (!connected.length && !post)
    return (
      <Empty
        icon="at-sign"
        title={offered.length ? 'Connect an account to start writing' : 'No network can be connected yet'}
        action={
          <div className="ok-stack">
            {offered.length > 0 && (
              <div className="sc-marks" aria-label="Networks you can connect">
                {offered.map((p) => (
                  <NetworkMark key={p.id} id={p.id} size={18} tile label={p.label} />
                ))}
              </div>
            )}
            <button type="button" className="btn btn-sm btn-primary" onClick={() => onConnect()}>
              Connect an account
            </button>
          </div>
        }
      >
        A post can only go to a network with a connected account.
        {catalogue.some((p) => p.soon_reason || p.awaiting_review)
          ? ' Some networks are marked Soon and cannot be connected yet: Accounts says what each one waits on.'
          : ''}
      </Empty>
    );

  return (
    <>
      {asking}
      <Panel
        title={post ? 'Change the post' : 'Compose'}
        hint="One post, every selected network. Publishing is charged per network."
        actions={
          <button type="button" className="btn btn-sm" disabled={!connected.length} onClick={() => setWriting(true)}>
            <Icon name="sparkles" /> Write with AI
          </button>
        }
      >
        <NetworkChips
          connected={connected}
          offered={offered}
          selected={platforms}
          onToggle={(id) => setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]))}
          onConnect={onConnect}
        />
        <AccountPicks accounts={active} selected={platforms} pinned={draft.pinnedAccountIds} onPin={set('pinnedAccountIds')} />
        {sets.loading || signatures.loading ? (
          <Skeleton lines={1} />
        ) : listOf(sets.data).length > 0 || listOf(signatures.data).length > 0 ? (
          <div className="sc-two">
            {listOf(sets.data).length > 0 && (
              <Field label="Saved set of accounts" hint={setNote || undefined}>
                <Pick
                  label="Saved set of accounts"
                  value=""
                  onChange={pickSet}
                  options={[{ id: '', label: 'Pick a set' }, ...listOf(sets.data).map((s) => ({ id: String(s.id), label: s.name }))]}
                />
              </Field>
            )}
            {listOf(signatures.data).length > 0 && (
              <Field label="Signature" hint="Added after the text on every network.">
                <Pick
                  label="Signature"
                  value={draft.signature}
                  onChange={set('signature')}
                  options={[
                    { id: '', label: "Each account's own" },
                    { id: 'none', label: 'None' },
                    ...listOf(signatures.data).map((s) => ({ id: String(s.id), label: s.name })),
                  ]}
                />
              </Field>
            )}
          </div>
        ) : null}
        {ideas.map((idea, n) => (
          <div key={n} className="cm-note">
            <p className="cm-text">
              <strong>{labelOf(idea.platform)}</strong> {idea.caption || idea.content}
            </p>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setDraft((cur) => ({
                  ...cur,
                  content: idea.caption || idea.content || '',
                  hashtags: (idea.hashtags || []).map((h) => String(h).replace(/^#/, '')).join(' ') || cur.hashtags,
                }));
                setIdeas([]);
              }}
            >
              Use this one
            </button>
          </div>
        ))}
        <Field label="Text">
          <textarea
            className="textarea input"
            rows={6}
            value={draft.content}
            placeholder="What do you want to say?"
            onChange={(e) => set('content')(e.target.value)}
          />
        </Field>
        <NetworkText
          connected={connected}
          selected={platforms}
          post={shape}
          overrides={draft.overrides}
          onOverride={(id, text) => set('overrides')((cur) => ({ ...cur, [id]: text }))}
          mediaOverrides={draft.mediaOverrides}
          onMediaOverride={(id, update) =>
            set('mediaOverrides')((cur) => {
              const next = { ...cur };
              if (update === null) delete next[id];
              else next[id] = update(cur[id] || []);
              return next;
            })
          }
          signatureFor={signatureFor}
          catalogue={catalogue}
          onBusy={onBusy}
        />
        <div className="sc-two">
          <Field label="Link">
            <input className="input" type="url" placeholder="https://" value={draft.link} onChange={(e) => set('link')(e.target.value)} />
          </Field>
          <Field label="Hashtags" hint="Separated by spaces or commas.">
            <input className="input" placeholder="coffee harbor" value={draft.hashtags} onChange={(e) => set('hashtags')(e.target.value)} />
          </Field>
        </div>
        <ShortenLinks draft={draft} onDraft={setDraft} />
        <Tags value={draft.tagIds} onChange={set('tagIds')} />
        <MediaField id="post-media" media={draft.media} onChange={set('media')} onBusy={onBusy} />
        {issues.length > 0 && (
          <ul className="sc-problems" role="alert">
            {issues.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        )}
        <Preview
          networks={connected.filter((p) => platforms.includes(p.id))}
          networkFor={(id) =>
            previewNetwork(shape, id, {
              override: draft.overrides[id],
              signature: signatureFor(id),
              media: draft.media,
              mediaOverrides: draft.mediaOverrides,
            })
          }
          accountOf={accountOf}
          catalogue={catalogue}
          capabilities={capabilities}
          parts={draft.parts}
          firstComment={draft.firstComment}
        />
        <NetworkOptions platforms={platforms} draft={draft} onChange={set('networkOptions')} accountIdOf={(id) => accountIdsOf(id)[0]} />
        <Thread
          parts={draft.parts}
          onParts={set('parts')}
          firstComment={draft.firstComment}
          onFirstComment={set('firstComment')}
          firstCommentDelay={draft.firstCommentDelay}
          onFirstCommentDelay={set('firstCommentDelay')}
          showFirstComment={draft.showFirstComment}
          onShowFirstComment={set('showFirstComment')}
          platforms={platforms}
          capabilities={capabilities}
          capsLoading={caps.loading}
          onBusy={onBusy}
        />
        <Plugs
          plugs={draft.plugs}
          onPlugs={set('plugs')}
          platforms={platforms}
          accounts={active}
          watchedAccountOf={(id) => accountIdsOf(id)[0] || null}
        />
        <Plan
          timing={draft.timing}
          onTiming={set('timing')}
          when={draft.when}
          onWhen={set('when')}
          queue={queue}
          onSettings={onSettings}
          repeatDays={draft.repeatDays}
          onRepeatDays={set('repeatDays')}
          repeatUntil={draft.repeatUntil}
          onRepeatUntil={set('repeatUntil')}
          maxRepeatDays={capabilities?.max_repeat_days || 365}
          needsApproval={draft.needsApproval}
          onNeedsApproval={set('needsApproval')}
        />
        {refusal && (
          <p className="cm-note is-bad" role="alert">
            {refusal}
          </p>
        )}
        <div className="sc-actions">
          {draft.needsApproval && (
            <span className="muted">A post that needs approval is not published right away: it goes out once it is approved.</span>
          )}
          {!platforms.length && connected.length > 0 && <span className="muted">Pick at least one network.</span>}
          <button type="button" className="btn" disabled={!canSave || busy} onClick={() => save(draft.timing)}>
            <Icon name={submitIcon} /> {submitLabel}
          </button>
          <button type="button" className="btn btn-primary" disabled={!canPublishNow || busy} onClick={() => save(TIMING.NOW)}>
            <Icon name="send" /> Publish now
          </button>
        </div>
      </Panel>
      {writing && (
        <FormModal
          title="Write with AI"
          hint="It writes a few captions in the voice of your brand. You pick one and change it. It uses credits."
          yes="Write"
          fields={[
            { key: 'topic', label: 'What it is about', type: 'area', rows: 3, required: true },
            { key: 'tone', label: 'Tone', placeholder: 'Warm and short' },
            { key: 'count', label: 'How many', type: 'number', min: 1, max: 5, empty: 3 },
          ]}
          onClose={() => setWriting(false)}
          onSave={async (f) => {
            const body = { ...f, platforms: platforms.length ? platforms : connectedIds.slice(0, 1), product_slug: product.slug };
            setIdeas(listOf(await api.post(`${SOCIAL}/posts/generate`, body, undefined, { slow: true })));
          }}
        />
      )}
    </>
  );
}
