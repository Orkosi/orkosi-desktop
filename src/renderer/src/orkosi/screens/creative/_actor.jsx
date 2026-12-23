/**
 * _actor.jsx — the Actor ad tab of Video generation: a presenter speaks the person's script to the camera, holding the
 * product or over a recording of the live site.
 *
 *   GET  /api/creative/videos/actors?product_slug=      the presenters, the scenes, the longest script of the plan
 *   POST /api/creative/videos/actors                    { name, gender, description } draws a presenter (charged); with
 *                                                       { source_image_key } it is the person's own portrait (free)
 *   POST /api/creative/videos/inputs                    stores that portrait, or the product's picture (_own-file.jsx)
 *   POST /api/creative/videos/estimate · /videos        with `video_type: 'talking_avatar'` and `actor_ad`
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Columns, Field, Icon, Load, Modal, Panel, Tabs, Toggle, useAct, useLoad } from '../../kit.jsx';
import { Choice, PlanNote, Tiles, usePrice } from './_parts.jsx';
import { StoreFile, takesWords } from './_own-file.jsx';
import { PickPicture } from './_pick-picture.jsx';
import { credits, upTo } from './_requests.js';
import { useMake } from './_studio.jsx';

const keyOf = (a) => (a.source === 'own' ? `own:${a.key}` : `stock:${a.id}`);
const wordsIn = (s) => s.trim().split(/\s+/).filter(Boolean).length;

/** What the ad still needs before it can start, in the person's words. */
function lacksOf(form, actor, scene, options) {
  const n = wordsIn(form.script);
  return [
    !actor && 'a presenter',
    n < (options.script?.min_words || 4) && 'a script of a few words',
    options.max_words && n > options.max_words && `a script of at most ${options.max_words} words on your plan`,
    scene?.needs === 'product_image' && !form.product && 'a picture of your product',
    scene?.needs === 'live_site' && scene.available === false && 'a live site (publish your product first)',
  ].filter(Boolean);
}

export function ActorAd({ appId, languages, inputs, onMade }) {
  const { product } = useOrkosi();
  const actors = useLoad(() => api.get('/creative/videos/actors', { product_slug: product.slug }).then(itemOf), [product.slug]);
  return (
    <Load state={actors}>
      {(options) =>
        options.on_plan === false ? (
          <PlanNote lines={['Actor ads are on a higher plan.']} />
        ) : (
          <ActorForm
            options={options}
            appId={appId}
            languages={languages}
            inputs={inputs}
            onMade={onMade}
            onActor={() => actors.reload(true)}
          />
        )
      }
    </Load>
  );
}

function ActorForm({ options, appId, languages, inputs, onMade, onActor }) {
  const { product } = useOrkosi();
  const { make, busy, asking } = useMake('video');
  const [form, setForm] = useState({
    actor: null,
    scene: options.default_scene || 'talking',
    script: '',
    captions: true,
    language: '',
    product: null,
  });
  const [show, setShow] = useState('all');
  const [making, setMaking] = useState(false);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const all = [...(options.own || []), ...(options.actors || [])];
  const actor = all.find((a) => keyOf(a) === form.actor);
  const scene = (options.scenes || []).find((s) => s.id === form.scene);
  const lacks = lacksOf(form, actor, scene, options);
  const seconds = Math.max(3, Math.ceil(wordsIn(form.script) / (options.words_per_second || 2.8)));
  const body = {
    product_slug: product.slug,
    ...(appId ? { app_id: appId } : {}),
    video_type: 'talking_avatar',
    preset: 'portrait',
    prompt: form.script.trim(),
    ...(form.language ? { language: form.language } : {}),
    actor_ad: {
      scene: form.scene,
      captions: form.captions,
      ...(actor?.source === 'own' ? { actor_key: actor.key } : { actor_id: actor?.id }),
      ...(form.scene === 'product' && form.product ? { product_image_key: form.product.key } : {}),
    },
  };
  const price = usePrice('video', lacks.length ? null : [body]);
  const shown = all.filter((a) => (show === 'own' ? a.source === 'own' : show === 'all' || a.gender === show));

  return (
    <div className="ok-stack">
      {asking}
      <Panel
        title="Presenter"
        actions={
          <button type="button" className="btn btn-sm" onClick={() => setMaking(true)}>
            <Icon name="user-plus" /> Make your own
          </button>
        }
      >
        <Tabs
          label="Presenters"
          value={show}
          onChange={setShow}
          items={[
            { id: 'all', label: 'All' },
            { id: 'female', label: 'Women' },
            { id: 'male', label: 'Men' },
            { id: 'own', label: 'Yours', count: (options.own || []).length },
          ]}
        />
        {shown.length ? (
          <Tiles
            small
            label="Presenters"
            value={form.actor}
            onPick={(id) => set({ actor: id })}
            items={shown.map((a) => ({
              id: keyOf(a),
              label: a.name,
              short:
                a.source === 'own'
                  ? a.origin === 'upload'
                    ? 'Your picture'
                    : 'Made for you'
                  : [a.age, a.setting].filter(Boolean).join(' · '),
              picture: a.src || a.url || '',
              icon: 'user-round',
            }))}
          />
        ) : (
          <p className="muted">You have not made a presenter yet.</p>
        )}
      </Panel>
      <Columns wide>
        <Panel title="Script">
          <Field
            label="What the presenter says"
            hint={`${wordsIn(form.script)} of ${options.max_words || 168} words, about ${form.script.trim() ? seconds : 0} seconds`}
          >
            <textarea
              className="input"
              rows={6}
              maxLength={options.script?.max_chars || 1500}
              value={form.script}
              onChange={(e) => set({ script: e.target.value })}
            />
          </Field>
          <Field label="Spoken in">
            <Choice
              value={form.language}
              onChange={(language) => set({ language })}
              items={[
                { id: '', label: 'The language of your brand kit' },
                ...(languages || []).map((l) => ({ id: l.code, label: l.label })),
              ]}
            />
          </Field>
          <Toggle
            label="Captions"
            hint="The words written on the picture, timed to the voice."
            checked={form.captions}
            onChange={(captions) => set({ captions })}
          />
        </Panel>
        <Panel title="Scene">
          <Tiles
            small
            label="Scene"
            value={form.scene}
            onPick={(id) => set({ scene: id })}
            items={(options.scenes || []).map((s) => ({
              id: s.id,
              label: s.label,
              short: s.short,
              note: s.available === false ? 'Publish your product first' : '',
            }))}
          />
          {scene?.needs === 'product_image' && (
            <PickPicture
              label="Your product"
              inputs={inputs}
              value={form.product}
              none="Pick one clear picture: the product alone on a plain background works best."
              onChange={(p) => set({ product: p })}
            />
          )}
        </Panel>
      </Columns>
      <PlanNote lines={price.error ? [price.error.message] : price.blocked} plans={!price.error || price.error.status === 402} />
      <div className="cr-bar">
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || lacks.length > 0 || price.blocked.length > 0}
          onClick={async () => onMade(await make([body], price.credits, 'An actor ad takes a few minutes.'))}
        >
          <Icon name={busy ? 'loader-circle' : 'sparkles'} className={busy ? 'spin' : ''} /> Create the ad
        </button>
        <span className="muted" role="status">
          {lacks.length
            ? `Still needs ${lacks.join(', ')}.`
            : price.loading
              ? 'Working out the price…'
              : upTo(price.credits) && `Costs ${upTo(price.credits)}`}
        </span>
      </div>
      {making && (
        <NewPresenter
          rules={options.make_own}
          inputs={inputs}
          onClose={() => setMaking(false)}
          onMade={(made) => {
            setMaking(false);
            if (made.key) set({ actor: keyOf({ ...made, source: 'own' }) });
            setShow('own');
            onActor();
          }}
        />
      )}
    </div>
  );
}

function NewPresenter({ rules, inputs, onClose, onMade }) {
  const { product } = useOrkosi();
  const { run, busy } = useAct();
  const [who, setWho] = useState({ name: '', gender: 'female', description: '' });
  const min = rules?.description?.min || 12;
  // (drawn from the words, which is charged; or a portrait of the person's own, which is free)
  const add = async (from) => {
    const body = { product_slug: product.slug, app_id: product.appId || undefined, name: who.name.trim() || undefined, gender: who.gender };
    const out = await run(
      () => api.post('/creative/videos/actors', { ...body, ...from }, undefined, { slow: true }),
      'Your presenter is ready.',
    );
    if (out) onMade(itemOf(out) || {});
  };
  return (
    <Modal
      title="Make your own presenter"
      hint={`Say who you want and Orkosi draws a person who does not exist.${rules?.credits ? ` It costs ${credits(rules.credits)}.` : ''}`}
      yes={rules?.credits ? `Make it for ${credits(rules.credits)}` : 'Make it'}
      busy={busy}
      disabled={!who.name.trim() || who.description.trim().length < min}
      onClose={onClose}
      onSubmit={() => add({ description: who.description.trim() })}
    >
      <Field label="Name">
        <input className="input" value={who.name} maxLength={40} onChange={(e) => setWho({ ...who, name: e.target.value })} />
      </Field>
      <Field label="Voice">
        <Choice
          value={who.gender}
          onChange={(gender) => setWho({ ...who, gender })}
          items={[
            { id: 'female', label: 'A woman' },
            { id: 'male', label: 'A man' },
          ]}
        />
      </Field>
      <Field label="What they look like" hint={`At least ${min} letters: age, clothes, the place behind them.`}>
        <textarea
          className="input"
          rows={3}
          maxLength={rules?.description?.max || 400}
          value={who.description}
          onChange={(e) => setWho({ ...who, description: e.target.value })}
        />
      </Field>
      <div className="ok-field">
        <span className="ok-field-label">Or use a portrait you have</span>
        <div className="cr-bar">
          <StoreFile
            kind="first_frame"
            inputs={inputs}
            label="Use a portrait"
            disabled={busy}
            onStored={(file) => add({ source_image_key: file.key })}
          />
        </div>
        <span className="muted">
          Free. A front-facing photo, head and shoulders, of someone who agreed to appear in your ads. {takesWords(inputs, 'first_frame')}.
        </span>
      </div>
    </Modal>
  );
}
