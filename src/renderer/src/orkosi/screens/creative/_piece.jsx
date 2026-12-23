/**
 * _piece.jsx — one picture or clip Orkosi made, large, in the same screen: what came out, the words to post it with,
 * and what can be done next with it.
 *
 *   GET  /api/creative/<images|videos>/:id                      the piece, read again while it is being made
 *   POST /api/creative/<images|videos>/:id/cancel               one still waiting for its turn is given up, uncharged
 *   POST /api/creative/<images|videos>/:id/keep                 { index, alt_text } keeps an output in brand media
 *   POST /api/creative/images/:id/reference                     { index } the next pictures follow this one
 *   POST /api/creative/images/:id/use-on-site                   { target, note, alt } files a task for the site
 *   POST /api/tasks/estimate                                    what that task usually costs
 *   POST /api/creative/videos/:id/shots/:index/regenerate       { prompt } makes one shot of a story again
 */
import { useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Copy, Facts, Field, Icon, Load, Modal, Page, Panel, Picture, Tabs, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Choice, Clip, PATHS, useFollow, usePrice } from './_parts.jsx';
import { Download } from './_download.jsx';
import { RunPanel } from './r2-brand-stages.jsx';
import { askedWords, formatOf } from './_briefs.js';
import { chargedWords, credits, isActive, progressOf, redoableShots, retryBody, statusTone, statusWords, upTo } from './_requests.js';

/** Where a picture can go on the site, and how the server names the task it files for it. */
const PLACES = [
  ['hero', 'Hero image', 'Hero image'],
  ['about', 'About section', 'About section'],
  ['services', 'Services section', 'Services section'],
  ['team', 'Team section', 'Team section'],
  ['testimonials', 'Testimonials', 'Testimonials section'],
  ['contact', 'Contact', 'Contact section'],
  ['og', 'Link preview (Open Graph)', 'Open Graph image'],
  ['other', 'Other', 'Other placement'],
];

function UseOnSite({ row, output, onClose, onFiled }) {
  const [target, setTarget] = useState('hero');
  const [note, setNote] = useState('');
  const [alt, setAlt] = useState(output.alt_text || '');
  const { run, busy } = useAct();
  const { product } = useOrkosi();
  const filedAs = PLACES.find((p) => p[0] === target)[2];
  const price = useLoad(
    () =>
      api
        .post('/tasks/estimate', { title: `Use generated image on the site: ${filedAs}`, output_type: 'code', product_slug: product.slug })
        .then(itemOf),
    [target],
  );
  const cost = price.data;
  const send = async () => {
    const out = await run(
      () => api.post(`/creative/images/${seg(row.id)}/use-on-site`, { target, alt, ...(note.trim() ? { note: note.trim() } : {}) }),
      'Your site team has the task.',
    );
    if (out) onFiled(itemOf(out));
  };
  return (
    <Modal
      title="Use on my site"
      hint="Your site team gets a task with this image, where it goes and its alt text. You can follow it in Tasks."
      yes="Send to my site"
      busy={busy}
      disabled={target === 'other' && note.trim().length < 3}
      onClose={onClose}
      onSubmit={send}
    >
      <Field label="Where">
        <Choice value={target} onChange={setTarget} items={PLACES.map(([id, label]) => ({ id, label }))} />
      </Field>
      {target === 'other' && (
        <Field label="Where exactly">
          <input
            className="input"
            value={note}
            maxLength={300}
            placeholder="The pricing page, above the plans"
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
      )}
      <Field label="Alt text" hint="What the picture shows, for someone who cannot see it.">
        <input className="input" value={alt} maxLength={300} onChange={(e) => setAlt(e.target.value)} />
      </Field>
      <p className="muted">
        {price.loading
          ? 'Working out what it costs…'
          : cost?.high
            ? `Billed on what it actually uses${cost.confidence === 'usual' ? `, usually about ${credits(cost.credits)}` : ''} (between ${fmt.num(Math.round(cost.low))} and ${credits(cost.high)}).`
            : 'Billed on what it actually uses. The amount shows on the task once it runs.'}
      </p>
    </Modal>
  );
}

const NETWORKS = [
  ['instagram', 'Instagram'],
  ['tiktok', 'TikTok'],
  ['x', 'X'],
  ['linkedin', 'LinkedIn'],
];
/** The words Orkosi wrote to post the piece with, one network at a time. */
function PostingWords({ copy }) {
  const list = NETWORKS.filter(([id]) => copy?.captions?.[id]);
  const [at, setAt] = useState(list[0]?.[0]);
  if (!list.length) return null;
  const tags = copy.hashtags?.[at] || [];
  const caption = copy.captions[at];
  // (the caption often carries its hashtags already: they are not said twice)
  const text = [caption, tags.filter((t) => !caption.includes(t)).join(' ')].filter(Boolean).join('\n\n');
  return (
    <Panel title="Words to post it with" hint={copy.title} actions={<Copy text={text} />}>
      <Tabs items={list.map(([id, label]) => ({ id, label }))} value={at} onChange={setAt} label="Network" />
      <p className="cr-words">{text}</p>
    </Panel>
  );
}

function Shots({ row, onStarted }) {
  const [open, setOpen] = useState(null);
  const [words, setWords] = useState('');
  const { run, busy } = useAct();
  const shots = redoableShots(row);
  const price = usePrice(
    'video',
    open === null
      ? null
      : [
          {
            product_slug: row.product_slug,
            preset: row.preset,
            quality: row.quality,
            duration_seconds: Number(row.options?.duration_seconds) || 8,
            shots: 1,
          },
        ],
  );
  if (!shots.length) return null;
  const again = async () => {
    const out = await run(
      () => api.post(`/creative/videos/${seg(row.id)}/shots/${open}/regenerate`, { prompt: words.trim() }),
      'The shot is being made again.',
    );
    if (out) onStarted(itemOf(out));
  };
  return (
    <Panel title="Shots" hint="Change one shot and keep the rest." flush>
      {shots.map((s) => (
        <div key={s.index} className="cr-make">
          <span className="muted">{s.index + 1}</span>
          <span className="cr-make-words">{s.prompt}</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setOpen(s.index);
              setWords(s.prompt);
            }}
          >
            Make it again
          </button>
        </div>
      ))}
      {open !== null && (
        <Modal
          title={`Make shot ${open + 1} again?`}
          hint="Only this shot is charged. The finished video is put together again with it, as a new piece."
          yes="Make it again"
          busy={busy}
          disabled={words.trim().length < 3}
          onClose={() => setOpen(null)}
          onSubmit={again}
        >
          <Field label="What this shot shows">
            <textarea className="input" rows={4} value={words} onChange={(e) => setWords(e.target.value)} />
          </Field>
          {price.credits > 0 && <p className="muted">It costs {upTo(price.credits)}.</p>}
        </Modal>
      )}
    </Panel>
  );
}

function Output({ row, output, onChanged, onUse }) {
  const { run, busy } = useAct();
  const { toast } = useOrkosi();
  const video = row.kind === 'video';
  const path = `${PATHS[row.kind] || PATHS.image}/${seg(row.id)}`;
  const label = output.alt_text || askedWords(row.prompt);
  const size = [
    output.width && `${output.width} × ${output.height}`,
    video && output.duration_seconds && `${Math.round(output.duration_seconds)} s`,
    output.bytes && fmt.bytes(output.bytes),
  ];
  return (
    <div className="cr-output">
      {video ? (
        <Clip src={output.url} poster={output.poster_url} label={label} />
      ) : (
        <Picture src={output.url} alt={label} className="cr-full" fit="contain" fallback={<Icon name="image-off" size={22} />} />
      )}
      <div className="cr-bar">
        <span className="muted">{size.filter(Boolean).join(' · ')}</span>
        {output.media_asset_id && <Badge tone="ok">In your brand media</Badge>}
      </div>
      <div className="cr-bar">
        {!video && (
          <button type="button" className="btn btn-sm btn-primary" onClick={() => onUse(output)}>
            Use on my site
          </button>
        )}
        {!output.media_asset_id && (
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy}
            onClick={async () => {
              if (
                await run(
                  () => api.post(`${path}/keep`, { index: output.index, alt_text: output.alt_text || undefined }),
                  'Kept in your brand media.',
                )
              )
                onChanged();
            }}
          >
            Keep
          </button>
        )}
        {!video && (
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy}
            title="The next pictures follow the style of this one"
            onClick={async () => {
              if (await run(() => api.post(`${path}/reference`, { index: output.index })))
                toast('The next pictures follow this one.', 'ok');
            }}
          >
            Use as reference
          </button>
        )}
        <Download
          src={output.url}
          name={`${row.kind || 'picture'}-${output.index + 1}.${(output.key || output.url || '').split('.').pop().slice(0, 4)}`}
        />
        {output.vector_url && <Download src={output.vector_url} name={`picture-${output.index + 1}.svg`} label="Download as SVG" />}
      </div>
    </div>
  );
}

/** @param {{ kind: 'image'|'video', id: string, appId: string|null, onBack: () => void, onOpen: (id: string) => void }} props */
export function Piece({ kind, id, appId, onBack, onOpen }) {
  const { product, go } = useOrkosi();
  const path = `${PATHS[kind]}/${seg(id)}`;
  const piece = useLoad(() => api.get(path).then(itemOf), [path]);
  const row = piece.data;
  useFollow(isActive(row), piece.reload);
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [placing, setPlacing] = useState(null);
  const [filed, setFiled] = useState(null);

  const again = async () => {
    const quote = Number(row.estimate_cents);
    if (
      !(await confirm({
        title: 'Try this again?',
        body:
          quote > 0
            ? `The same request is sent once more. It costs up to ${credits(quote)}.`
            : 'The same request is sent once more. The amount shows here once it is made.',
        yes: 'Try again',
      }))
    )
      return;
    const out = await run(() => api.post(PATHS[kind], retryBody(row, { slug: product.slug, appId }), undefined, { slow: true }));
    if (out) onOpen(itemOf(out).id);
  };
  const giveUp = async () => {
    if (!(await confirm({ title: 'Cancel this one?', body: 'It has not started, so nothing is charged.', yes: 'Cancel it', danger: true })))
      return;
    if (await run(() => api.post(`${path}/cancel`), 'Cancelled.')) piece.reload(true);
  };

  return (
    <Page
      title={kind === 'video' ? 'Your clip' : 'Your picture'}
      hint={row ? [fmt.time(row.created_at), chargedWords(row)].filter(Boolean).join(' · ') : ''}
      back={{ label: kind === 'video' ? 'All clips' : 'All pictures', onClick: onBack }}
      actions={
        row && (
          <>
            {row.status === 'queued' && (
              <button type="button" className="btn" disabled={busy} onClick={giveUp}>
                Cancel
              </button>
            )}
            {(row.status === 'failed' || row.status === 'cancelled') && (
              <button type="button" className="btn btn-primary" disabled={busy} onClick={again}>
                <Icon name="rotate-cw" /> Try again
              </button>
            )}
          </>
        )
      }
    >
      {asking}
      <Load state={piece}>
        {(it) => {
          const going = isActive(it) ? progressOf(it) : null;
          const shots = it.options?.shots?.length || 1;
          return (
            <div className="ok-stack">
              {going && (
                <Panel title={kind === 'video' ? 'Your clip is being made' : 'Your picture is being made'}>
                  <RunPanel kind={kind} row={it} progress={going} />
                </Panel>
              )}
              {it.status === 'failed' && (
                <Panel title="This one could not be made">
                  <p>{it.error_message || 'The studio did not say why. Try again.'}</p>
                  {it.error_code === 'CONTENT_POLICY' && (
                    <p className="muted">
                      The words are the reason, so the same request is refused again. Change the wording and make a new one.
                    </p>
                  )}
                </Panel>
              )}
              {filed && (
                <p className="cr-note" role="status">
                  <Icon name="circle-check" size={14} /> Your site team has it as task {filed.task_id}.
                  <button type="button" className="btn btn-sm" onClick={() => go('tasks', { task: Number(filed.task_id) })}>
                    Open the task
                  </button>
                </p>
              )}
              {it.outputs?.length > 0 && (
                <div className="cr-outputs">
                  {it.outputs.map((o) => (
                    <Output key={o.index} row={it} output={o} onUse={setPlacing} onChanged={() => piece.reload(true)} />
                  ))}
                </div>
              )}
              <PostingWords copy={it.copy} />
              <Shots row={it} onStarted={(next) => onOpen(next.id)} />
              <Panel title="What was asked">
                <p className="cr-words">{it.options?.script || it.options?.source_prompt || it.prompt}</p>
                <Facts
                  items={[
                    [
                      'State',
                      <Badge key="s" tone={statusTone(it.status)}>
                        {statusWords(it.status)}
                      </Badge>,
                    ],
                    ['Format', [formatOf(it.preset).label, formatOf(it.preset).ratio].filter(Boolean).join(' ')],
                    ['Quality', fmt.words(it.quality)],
                    kind === 'video' && [
                      'Length',
                      `${shots > 1 ? `${shots} × ` : ''}${it.options?.duration_seconds || 8} s${it.options?.end_card ? ' and your end card' : ''}`,
                    ],
                    ['Brand kit', it.brand_aware === false ? 'Not used' : 'Used'],
                  ]}
                />
              </Panel>
            </div>
          );
        }}
      </Load>
      {placing && (
        <UseOnSite
          row={row}
          output={placing}
          onClose={() => setPlacing(null)}
          onFiled={(task) => {
            setPlacing(null);
            setFiled(task);
          }}
        />
      )}
    </Page>
  );
}
