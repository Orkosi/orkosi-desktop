/**
 * _looks.jsx — the look of the site, the kind of pictures it is drawn with, and the layout of its landing page. Each
 * change says what it does and what it costs before it is made; a redraw is a task, and it is the person's choice.
 *
 *   GET  /api/customer-apps/:app/brand/look              the look worn now and the ones on offer
 *   POST …/brand/look/estimate { look }                  what is free, and what drawing the pictures again costs
 *   PUT  …/brand/look { look, redraw, keep_typefaces }
 *   GET  …/brand/picture-world · POST …/estimate { world } · PUT { world, redraw }
 *   GET  …/brand/landing-template · POST …/estimate { template } · PUT { template }
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Icon, Load, Modal, Panel, Picture, Toggle, useAct, useLoad } from '../../kit.jsx';
import { ADMIN_ONLY, LookSample, PickCards, credits, taskPrice, useCanEdit } from './_parts.jsx';
import { Compare, confidenceWords } from './r2-brand-compare.jsx';

const listed = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);
const faces = (t) => [...new Set([t?.heading, t?.body].filter(Boolean))].join(' and ');

/** Something the product does not have (404) shows no card at all; any other refusal is said. */
const absent = (state) => state.error?.status === 404;

export function Looks({ base }) {
  const [task, setTask] = useState(null);
  const { go } = useOrkosi();
  return (
    <>
      {task && (
        <p className="bk-note bk-bar" role="status">
          <Icon name="circle-check" size={14} /> Task {task} was started for it.
          <button type="button" className="btn btn-sm" onClick={() => go('tasks', { task: Number(task) })}>
            Open the task
          </button>
        </p>
      )}
      <Look base={base} onTask={setTask} />
      <World base={base} onTask={setTask} />
      <Layout base={base} onTask={setTask} />
    </>
  );
}

function Look({ base, onTask }) {
  const canEdit = useCanEdit();
  const look = useLoad(() => api.get(`${base}/brand/look`).then(itemOf), [base]);
  const [next, setNext] = useState(null);
  if (absent(look)) return null;
  return (
    <Panel title="Look" hint={canEdit ? 'The ground, the ink, the surfaces, the corners and the button colour of your site.' : ADMIN_ONLY}>
      <Load state={look}>
        {({ present, options }) => (
          <>
            <p className="bk-note">
              {[
                present?.name && `${present.name}.`,
                `Your site wears it now${present?.ground ? `: ground ${present.ground}, buttons ${present.button} and headlines in ${present.headline}` : ''}.`,
              ]
                .filter(Boolean)
                .join(' ')}
            </p>
            <PickCards
              label="Look"
              disabled={!canEdit}
              value={options.find((o) => o.current)?.family}
              onPick={(id) => setNext(options.find((o) => o.family === id))}
              items={options.map((o) => ({
                id: o.family,
                label: o.name,
                hint: o.vibe,
                show: (
                  <LookSample
                    tokens={o.tokens}
                    heading={o.typography?.display}
                    body={o.typography?.body}
                    weight={o.typography?.displayWeight}
                    radius={o.typography?.radius}
                    words={o.tagline}
                  />
                ),
                badge: o.current ? <Badge tone="ok">In use</Badge> : o.suggested ? <Badge tone="info">Suggested</Badge> : null,
              }))}
            />
          </>
        )}
      </Load>
      {next && (
        <ChangeLook
          base={base}
          look={next}
          worn={look.data}
          onClose={() => setNext(null)}
          onDone={(task) => {
            setNext(null);
            look.reload(true);
            if (task) onTask(task);
          }}
        />
      )}
    </Panel>
  );
}

/** `worn`: the look the site wears now and the ones on offer (GET …/brand/look), for the Now scene beside the new one */
function ChangeLook({ base, look, worn, onClose, onDone }) {
  const { product } = useOrkosi();
  const { run, busy } = useAct();
  const [redraw, setRedraw] = useState(false);
  const [keep, setKeep] = useState(null);
  const price = useLoad(() => api.post(`${base}/brand/look/estimate`, { look: look.family }).then(itemOf), [base, look.family]);
  const e = price.data;
  const same = e?.changed === false;
  const now = faces(e?.typefaces?.now);
  const then = faces(e?.typefaces?.look);
  const differ = Boolean(now && then && now !== then);
  // (typefaces the person saved themselves are kept unless they say otherwise)
  const keeping = keep ?? e?.typefaces?.own === true;
  const pictures = e?.pictures === null || e?.pictures === undefined ? null : Number(e.pictures);
  const send = async () => {
    const out = await run(
      () => api.put(`${base}/brand/look`, { look: look.family, redraw, ...(differ ? { keep_typefaces: keeping } : {}) }),
      `Your brand now wears the ${look.name} look.`,
    );
    if (out) onDone(itemOf(out)?.task_id);
  };
  return (
    <Modal
      title={`Change the look to ${look.name}?`}
      yes={redraw ? 'Change the look and redraw the pictures' : 'Change the look'}
      busy={busy}
      disabled={same || price.loading}
      onClose={onClose}
      onSubmit={send}
      wide
    >
      {look.reason && <p className="muted">{look.reason}</p>}
      {same ? (
        <p>This is the look your site already wears. Nothing changes.</p>
      ) : (
        <>
          <Compare look={worn} picked={look} estimate={e} keeping={differ && keeping} loading={price.loading} />
          <p>
            The whole look of {product.name} changes to {look.name}. Your logo, your words, your pictures and the layout of your pages stay
            as they are. Your site takes the new look when it is published again, a few minutes after you confirm.
          </p>
          <p>
            {price.loading
              ? 'Working out what the change costs…'
              : price.error
                ? 'The price of drawing your pictures again could not be read just now, so it is not offered here. Changing the look itself is free.'
                : `Free: ${listed(e.free?.length ? e.free : ['the brand kit'])} are redrawn in the new look at no charge.`}
          </p>
          {differ && (
            <Toggle label={`Keep my typefaces, ${now}`} hint={`The look comes with ${then}.`} checked={keeping} onChange={setKeep} />
          )}
          {e && pictures !== 0 && (
            <Toggle
              label={
                pictures
                  ? `Draw the ${pictures === 1 ? 'picture' : `${pictures} pictures`} of my pages again`
                  : 'Draw the pictures of my pages again'
              }
              hint={[
                `A picture keeps the colours it was drawn in. Drawing them again is a task of its own.`,
                taskPrice(e),
                confidenceWords(e),
              ]
                .filter(Boolean)
                .join(' ')}
              checked={redraw}
              onChange={setRedraw}
            />
          )}
        </>
      )}
    </Modal>
  );
}

const MOTION = {
  step: 'What enters a page arrives in a few hard steps.',
  slide: 'What enters a page slides into place.',
  fade: 'What enters a page fades in.',
};

function World({ base, onTask }) {
  const canEdit = useCanEdit();
  const { product } = useOrkosi();
  const { run, busy } = useAct();
  const world = useLoad(() => api.get(`${base}/brand/picture-world`).then(itemOf), [base]);
  const [next, setNext] = useState(null);
  const price = useLoad(() => api.post(`${base}/brand/picture-world/estimate`, { world: next.id }).then(itemOf), [next?.id], {
    skip: !next,
  });
  if (absent(world)) return null;
  const change = async (redraw) => {
    const out = await run(() => api.put(`${base}/brand/picture-world`, { world: next.id, redraw }), 'Changed.');
    if (!out) return;
    setNext(null);
    world.reload(true);
    if (itemOf(out)?.task_id) onTask(itemOf(out).task_id);
  };
  return (
    <Panel
      title="Picture world"
      hint="How every picture of the brand is drawn: the site, the blog covers, the social pictures and the ads."
    >
      <Load state={world}>
        {({ picture_world: now, options }) => (
          <>
            <p className="bk-note">
              {now.label}: {now.description}{' '}
              <span className="muted">
                {!now.set
                  ? 'This site was made before brands had a picture world, so its pictures are photographs.'
                  : now.source === 'inferred'
                    ? 'It was chosen from your kind of business when the site was made.'
                    : 'You chose it.'}
              </span>
            </p>
            <PickCards
              label="Picture world"
              disabled={!canEdit}
              value={now.key}
              onPick={(id) => setNext(options.find((o) => o.id === id))}
              items={options.map((o) => ({
                id: o.id,
                label: o.label,
                hint: o.description,
                picture: o.preview,
                badge: o.current ? <Badge tone="ok">In use</Badge> : null,
              }))}
            />
          </>
        )}
      </Load>
      {next && (
        <Modal
          title={`Draw the pictures as ${next.label}?`}
          onClose={() => setNext(null)}
          busy={busy}
          footer={
            <div className="row end">
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setNext(null)}>
                Cancel
              </button>
              <button type="button" className="btn" disabled={busy} onClick={() => change(false)}>
                Change for new pictures only
              </button>
              <button type="button" className="btn btn-primary" disabled={busy || price.loading} onClick={() => change(true)}>
                Change and redraw
              </button>
            </div>
          }
        >
          <Picture src={next.preview} alt={next.label} className="bk-card-picture" />
          <p>
            {next.description} {MOTION[next.motion]}
          </p>
          <p>
            <strong>Change and redraw:</strong> one task draws the pictures of {product.name} again. The pages keep their sections and their
            words; your own photos and your logo are not touched. {price.loading ? 'Working out what it costs…' : taskPrice(price.data)}
          </p>
          <p>
            <strong>Change for new pictures only:</strong> the pictures the site has now stay. No task, no credits.
          </p>
        </Modal>
      )}
    </Panel>
  );
}

function Layout({ base, onTask }) {
  const canEdit = useCanEdit();
  const { run, busy } = useAct();
  const layout = useLoad(() => api.get(`${base}/brand/landing-template`).then(itemOf), [base]);
  const [next, setNext] = useState(null);
  const price = useLoad(() => api.post(`${base}/brand/landing-template/estimate`, { template: next.id }).then(itemOf), [next?.id], {
    skip: !next,
  });
  if (absent(layout)) return null;
  const change = async () => {
    const out = await run(() => api.put(`${base}/brand/landing-template`, { template: next.id }), 'Changed.');
    if (!out) return;
    setNext(null);
    layout.reload(true);
    if (itemOf(out)?.task_id) onTask(itemOf(out).task_id);
  };
  const built = price.data?.page_built;
  return (
    <Panel title="Layout of the landing page" hint="Where the headline, the picture and the sections go.">
      <Load state={layout}>
        {({ landing_template: now, options }) => (
          <>
            <p className="bk-note">
              {now.label}: {now.description} <span className="muted">{now.reason_words}</span>
            </p>
            {options.length > 1 ? (
              <PickCards
                label="Layout"
                disabled={!canEdit}
                value={now.id}
                onPick={(id) => id !== now.id && setNext(options.find((o) => o.id === id))}
                items={options.map((o) => ({
                  id: o.id,
                  label: o.label,
                  hint: o.description,
                  picture: o.preview,
                  badge: o.id === now.id ? <Badge tone="ok">In use</Badge> : null,
                }))}
              />
            ) : (
              <p className="muted bk-note">This is the one layout that fits your kind of business today.</p>
            )}
          </>
        )}
      </Load>
      {next && (
        <Modal
          title={`Use the layout ${next.label}?`}
          yes={built ? 'Change and rebuild the page' : 'Use this layout'}
          busy={busy}
          disabled={price.loading}
          onClose={() => setNext(null)}
          onSubmit={change}
        >
          <Picture src={next.preview} alt={next.label} className="bk-card-picture" />
          <p>{next.description}</p>
          <p>
            {price.loading
              ? 'Working out what it costs…'
              : built
                ? `One task builds your landing page again in this layout. ${price.data.credits ? `It usually costs about ${credits(price.data.credits)}.` : taskPrice(null)}`
                : 'Your landing page is not built yet, so it is built in this layout when its turn comes. Nothing is charged now.'}
          </p>
        </Modal>
      )}
    </Panel>
  );
}
