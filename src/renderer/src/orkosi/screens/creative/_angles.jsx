/**
 * _angles.jsx — the angles of Creative that converts: pick where the ad runs, how it is told and its length, and Orkosi
 * writes the angles; change the words of one, see its price, film it.
 *
 *   GET   /api/creative/formats?product_slug=            surfaces, structures and the formats they make, with prices
 *   POST  /api/creative/cards                            { format_id } writes a batch in the background
 *   GET   /api/creative/cards?product_slug=&batch_id=    the angles, read until the batch is there
 *   PATCH /api/creative/cards/:id                        { hook, cta, script } changes the words (it is scored again)
 *   GET   /api/creative/cards/:id/estimate?quality=      what filming it costs
 *   POST  /api/creative/cards/:id/render                 { quality } films it
 */
import { useEffect, useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Field, Icon, Load, Modal, Panel, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Choice, PlanNote, useFollow } from './_parts.jsx';
import { credits, upTo } from './_requests.js';

const uniq = (list) => [...new Set(list)];

export function Angles({ appId }) {
  const { product } = useOrkosi();
  const formats = useLoad(() => api.get('/creative/formats', { product_slug: product.slug }).then(itemOf), [product.slug]);
  return <Load state={formats}>{(catalogue) => <Pick catalogue={catalogue} appId={appId} />}</Load>;
}

function Pick({ catalogue, appId }) {
  const { product } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const all = catalogue.formats || [];
  const [pick, setPick] = useState(() => ({ surface: all[0]?.surface, structure: all[0]?.structure, seconds: all[0]?.length_seconds }));
  const [writing, setWriting] = useState(null); // { batch, since } while Orkosi writes
  const cards = useLoad(() => api.get('/creative/cards', { product_slug: product.slug, limit: 48 }), [product.slug]);
  const rows = listOf(cards.data);

  // a batch is there once one of its cards is; one that never comes is said after two minutes
  const arrived = writing && rows.some((c) => c.batch_id === writing.batch);
  const [late, setLate] = useState(false);
  useFollow(Boolean(writing) && !arrived && !late, cards.reload, 3000);
  useEffect(() => {
    if (!writing || arrived) return undefined;
    const timer = setTimeout(() => setLate(true), 120000);
    return () => clearTimeout(timer);
  }, [writing, arrived]);

  const here = all.filter((f) => f.surface === pick.surface);
  const told = here.filter((f) => f.structure === pick.structure);
  const format = told.find((f) => f.length_seconds === pick.seconds);
  const choose = (patch) => {
    // (each choice narrows the next: what does not exist for it moves to the first that does)
    const next = { ...pick, ...patch };
    const s = all.filter((f) => f.surface === next.surface);
    if (!s.some((f) => f.structure === next.structure)) next.structure = s[0]?.structure;
    const t = s.filter((f) => f.structure === next.structure);
    if (!t.some((f) => f.length_seconds === next.seconds)) next.seconds = t[0]?.length_seconds;
    setPick(next);
  };
  const structures = (catalogue.structures || []).filter((s) => here.some((f) => f.structure === s.id));
  const count = format?.angles?.count || 8;
  const price = format?.angles?.credits;

  const write = async (exclude = []) => {
    const yes = await confirm({
      title: `Write ${count} angles?`,
      body: `Orkosi writes them from your brand kit.${price ? ` It costs about ${credits(price)}.` : ''} Filming one is a separate step with its own price.`,
      yes: 'Write them',
    });
    if (!yes) return;
    const out = await run(() =>
      api.post('/creative/cards', {
        product_slug: product.slug,
        format_id: format.id,
        ...(appId ? { app_id: appId } : {}),
        ...(exclude.length ? { exclude_ids: exclude } : {}),
      }),
    );
    if (!out) return;
    setLate(false);
    setWriting({ batch: itemOf(out).batch_id });
    cards.reload(true);
  };

  if (!all.length) return <Empty icon="megaphone" title="No format on offer yet" />;
  const shown = rows.filter((c) => c.format_id === format?.id);
  return (
    <div className="ok-stack">
      {asking}
      <Panel title="What the ad is">
        <div className="ok-form-row">
          <Field label="Where it runs">
            <Choice value={pick.surface} onChange={(surface) => choose({ surface })} items={catalogue.surfaces || []} />
          </Field>
          <Field label="How it is told">
            <Choice value={pick.structure} onChange={(structure) => choose({ structure })} items={structures} />
          </Field>
          <Field label="Length">
            <Choice
              value={pick.seconds}
              onChange={(s) => choose({ seconds: Number(s) })}
              items={uniq(told.map((f) => f.length_seconds)).map((n) => ({ id: n, label: `${n} seconds` }))}
            />
          </Field>
        </div>
        <p className="muted">{structures.find((s) => s.id === pick.structure)?.short}</p>
        <PlanNote
          lines={format?.plan?.locked ? (format.plan.reasons?.length ? format.plan.reasons : ['This format is on a higher plan.']) : []}
        />
        <div className="cr-bar">
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !format || format.plan?.locked || (writing && !arrived && !late)}
            onClick={() => write(shown.slice(0, 48).map((c) => c.id))}
          >
            <Icon name="pen-line" /> {shown.length ? `Write ${count} more` : `Write ${count} angles`}
          </button>
          <span className="muted">
            {[
              price && `About ${credits(price)}`,
              format?.estimate?.fast?.credits && `filming one costs ${upTo(format.estimate.fast.credits)}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </div>
      </Panel>
      {writing && !arrived && (
        <p className="cr-note" role="status">
          <Icon name={late ? 'circle-alert' : 'loader-circle'} className={late ? '' : 'spin'} />{' '}
          {late
            ? 'The angles are taking longer than they should. They appear here if they arrive, or write them again.'
            : 'Writing the angles. This takes up to a minute and a half.'}
        </p>
      )}
      <Load state={cards}>
        {() =>
          shown.length ? (
            shown.map((c) => <Angle key={c.id} card={c} onChanged={() => cards.reload(true)} />)
          ) : (
            <Empty icon="megaphone" title="No angle for this format yet">
              Each angle is one idea for the ad: the line that stops the scroll, what is seen, and the call to action.
            </Empty>
          )
        }
      </Load>
    </div>
  );
}

function Angle({ card, onChanged }) {
  const { go } = useOrkosi();
  const [open, setOpen] = useState(null); // 'words' | 'film'
  const score = Number(card.scores?.total);
  return (
    <Panel
      title={card.hook}
      hint={card.angle}
      actions={
        <>
          {score > 0 && <Badge tone={score >= 18 ? 'ok' : score >= 12 ? 'warn' : 'muted'}>{Math.round(score)} of 25</Badge>}
          {card.generation_id ? (
            <button type="button" className="btn btn-sm" onClick={() => go('video-generation', { generation: card.generation_id })}>
              See the clip
            </button>
          ) : (
            <>
              <button type="button" className="btn btn-sm" onClick={() => setOpen('words')}>
                Change the words
              </button>
              <button type="button" className="btn btn-sm btn-primary" onClick={() => setOpen('film')}>
                Film it
              </button>
            </>
          )}
        </>
      }
    >
      {(card.script || []).map((s, i) => (
        <div key={i} className="cr-shot is-read">
          <span>{i + 1}</span>
          <span>
            {s.visual}
            {s.voice && <span className="muted"> Said: {s.voice}</span>}
            {s.on_screen && <span className="muted"> On screen: {s.on_screen}</span>}
          </span>
          <span className="muted">{s.seconds ? `${s.seconds} s` : ''}</span>
        </div>
      ))}
      <p>
        <span className="muted">Call to action:</span> {card.cta}
      </p>
      {open === 'words' && (
        <Words
          card={card}
          onClose={() => setOpen(null)}
          onSaved={() => {
            setOpen(null);
            onChanged();
          }}
        />
      )}
      {open === 'film' && <Film card={card} onClose={() => setOpen(null)} />}
    </Panel>
  );
}

function Words({ card, onClose, onSaved }) {
  const { run, busy } = useAct();
  const [hook, setHook] = useState(card.hook);
  const [cta, setCta] = useState(card.cta);
  const [script, setScript] = useState(() =>
    (card.script || []).map((s, index) => ({ index, visual: s.visual || '', voice: s.voice, on_screen: s.on_screen })),
  );
  const line = (i, patch) => setScript(script.map((s, n) => (n === i ? { ...s, ...patch } : s)));
  const save = async () => {
    if (await run(() => api.patch(`/creative/cards/${seg(card.id)}`, { hook: hook.trim(), cta: cta.trim(), script }), 'Saved.')) onSaved();
  };
  return (
    <Modal
      title="Change the words"
      wide
      busy={busy}
      onClose={onClose}
      onSubmit={save}
      disabled={hook.trim().length < 2 || cta.trim().length < 2 || script.some((s) => s.visual.trim().length < 3)}
    >
      <Field label="Opening line">
        <input className="input" value={hook} maxLength={120} onChange={(e) => setHook(e.target.value)} />
      </Field>
      {script.map((s, i) => (
        <div key={i} className="ok-form-row">
          <Field label={`Shot ${i + 1}: what is seen`}>
            <textarea className="input" rows={2} value={s.visual} onChange={(e) => line(i, { visual: e.target.value })} />
          </Field>
          {s.voice !== null && s.voice !== undefined && (
            <Field label="What is said">
              <textarea className="input" rows={2} value={s.voice} onChange={(e) => line(i, { voice: e.target.value })} />
            </Field>
          )}
          {s.on_screen !== null && s.on_screen !== undefined && (
            <Field label="Words on screen">
              <textarea className="input" rows={2} value={s.on_screen} onChange={(e) => line(i, { on_screen: e.target.value })} />
            </Field>
          )}
        </div>
      ))}
      <Field label="Call to action">
        <input className="input" value={cta} maxLength={80} onChange={(e) => setCta(e.target.value)} />
      </Field>
    </Modal>
  );
}

function Film({ card, onClose }) {
  const { go } = useOrkosi();
  const { run, busy } = useAct();
  const [quality, setQuality] = useState('fast');
  const price = useLoad(() => api.get(`/creative/cards/${seg(card.id)}/estimate`, { quality }).then(itemOf), [card.id, quality]);
  const film = async () => {
    const out = await run(() => api.post(`/creative/cards/${seg(card.id)}/render`, { quality }), 'It is being filmed.');
    if (out) go('video-generation', { generation: itemOf(out).id });
  };
  return (
    <Modal
      title="Film this angle?"
      hint={card.hook}
      yes={price.data?.credits ? `Film it for ${upTo(price.data.credits)}` : 'Film it'}
      busy={busy}
      disabled={price.loading}
      onClose={onClose}
      onSubmit={film}
    >
      <Field label="Quality">
        <Choice
          value={quality}
          onChange={setQuality}
          items={[
            { id: 'fast', label: 'Fast. Ready in a few minutes.' },
            { id: 'cinematic', label: 'Cinematic. The highest quality.' },
          ]}
        />
      </Field>
      <p className="muted" role="status">
        {price.loading
          ? 'Working out the price…'
          : price.error
            ? price.error.message
            : `${price.data?.seconds ? `${fmt.num(Math.round(price.data.seconds))} seconds. ` : ''}It costs ${upTo(price.data?.credits) || 'credits'}. You are charged for what is made.`}
      </p>
    </Modal>
  );
}
