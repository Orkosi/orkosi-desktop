/**
 * _own-clip.jsx — the "From your own file" tab of Video generation: a portrait that speaks, a clip whose mouth follows
 * a voice recording, a clip made full HD. Which of them the plan has, and what each starts from, is the server's.
 *
 *   GET  /api/creative/video-engines                    `types[]` with `starts_from` { needs, needs_one, transform }
 *   POST /api/creative/videos/inputs                    stores a file (_own-file.jsx)
 *   POST /api/creative/videos/estimate · /videos        { video_type, source_image_key | source_clip_key | voice_track_key }
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Columns, Empty, Field, Icon, Load, Panel, Toggle, useLoad } from '../../kit.jsx';
import { formatOf } from './_briefs.js';
import { INPUTS, OwnFile } from './_own-file.jsx';
import { Formats, PlanNote, Tiles, usePrice } from './_parts.jsx';
import { kitReady, upTo } from './_requests.js';
import { useMake } from './_studio.jsx';

const SHORT = {
  talking_avatar: 'The person in your picture says your words.',
  lip_sync: 'The mouth in your clip follows your recording.',
  upscale_extend: 'Your clip again, in full HD.',
};
const NEEDS = { first_frame: 'a picture', clip: 'a video clip', voice_track: 'a voice recording', script: 'a script' };

export function OwnClip({ options, onMade }) {
  const registry = useLoad(() => api.get('/creative/video-engines').then(itemOf), []);
  const typesOf = (r) => (r?.types || []).filter((t) => t.starts_from?.transform);
  return (
    <Load
      state={registry}
      isEmpty={(r) => !typesOf(r).length}
      empty={
        <Empty icon="film" title="Not on your plan">
          Clips made from your own file are not on your plan.
        </Empty>
      }
    >
      {(r) => <Form types={typesOf(r)} options={options} onMade={onMade} />}
    </Load>
  );
}

function Form({ types, options, onMade }) {
  const { product } = useOrkosi();
  const { make, busy, asking } = useMake('video');
  const [picked, setPicked] = useState(types[0].id);
  const [files, setFiles] = useState({});
  const [script, setScript] = useState('');
  const [preset, setPreset] = useState('landscape');
  const [logo, setLogo] = useState(false);
  const type = types.find((t) => t.id === picked) || types[0];
  const { needs = [], needs_one: oneOf = [] } = type.starts_from;
  const kinds = [...needs, ...oneOf].filter((k) => INPUTS[k]);
  const speaks = oneOf.includes('script');
  // (a type that starts from a clip hands the person's own footage back: no format, no logo on it)
  const isNew = !needs.includes('clip');
  const has = (k) => (k === 'script' ? script.trim().length >= 3 : Boolean(files[k]));
  const lacks = [
    ...needs.filter((k) => !has(k)).map((k) => NEEDS[k] || k),
    ...(oneOf.length && !oneOf.some(has) ? [oneOf.map((k) => NEEDS[k] || k).join(' or ')] : []),
  ];
  const request = {
    product_slug: product.slug,
    video_type: type.id,
    ...(isNew ? { preset } : {}),
    ...(speaks && has('script') && !files.voice_track ? { prompt: script.trim() } : {}),
    ...Object.fromEntries(kinds.filter((k) => files[k]).map((k) => [INPUTS[k].field, files[k].key])),
    ...(isNew && logo ? { logo: 'on' } : {}),
  };
  const price = usePrice('video', lacks.length ? null : [request]);
  const create = async () =>
    onMade(await make([{ ...request, ...(product.appId ? { app_id: product.appId } : {}) }], price.credits, 'This takes a few minutes.'));

  return (
    <div className="ok-stack">
      {asking}
      <Panel title="What should happen to it?">
        <Tiles
          small
          label="What should happen to it?"
          value={type.id}
          onPick={setPicked}
          items={types.map((t) => ({ id: t.id, label: t.label, short: SHORT[t.id] }))}
        />
      </Panel>
      <Columns wide={isNew}>
        <Panel title={kinds.length > 1 ? 'Your files' : 'Your file'} hint="Use files you own the rights to.">
          {kinds.map((kind) => (
            <OwnFile
              key={`${type.id}:${kind}`}
              kind={kind}
              inputs={options.inputs}
              label={kind === 'first_frame' ? 'Portrait picture' : kind === 'clip' ? 'Video clip' : 'Voice recording'}
              hint={
                kind === 'first_frame'
                  ? 'A front-facing photo of the person who speaks.'
                  : speaks
                    ? 'With a recording it is used word for word; without one the script is spoken.'
                    : ''
              }
              value={files[kind]}
              onChange={(file) => setFiles((now) => ({ ...now, [kind]: file }))}
            />
          ))}
          {speaks && !files.voice_track && (
            <Field label="Script" hint="The person in your picture says these words exactly. The length follows the script.">
              <textarea
                className="input"
                rows={4}
                maxLength={options.prompt_max || 1500}
                value={script}
                onChange={(e) => setScript(e.target.value)}
              />
            </Field>
          )}
        </Panel>
        {isNew && (
          <Panel title="The clip">
            <div className="ok-field">
              <span className="ok-field-label">Format</span>
              <Formats list={(options.presets || []).map((p) => formatOf(p.id, p.label))} picked={[preset]} onPick={setPreset} />
            </div>
            <Toggle
              label="Logo in the corner"
              hint="Your real logo in a corner, never redrawn."
              checked={logo}
              disabled={!kitReady(options)}
              onChange={setLogo}
            />
          </Panel>
        )}
      </Columns>
      <PlanNote lines={price.error ? [price.error.message] : price.blocked} plans={!price.error || price.error.status === 402} />
      <div className="cr-bar">
        <button type="button" className="btn btn-primary" disabled={busy || lacks.length > 0 || price.blocked.length > 0} onClick={create}>
          <Icon name={busy ? 'loader-circle' : 'sparkles'} className={busy ? 'spin' : ''} /> Create the clip
        </button>
        <span className="muted" role="status">
          {lacks.length
            ? `Still needs ${lacks.join(' and ')}.`
            : price.loading
              ? 'Working out the price…'
              : upTo(price.credits) && `Costs ${upTo(price.credits)}`}
        </span>
      </div>
    </div>
  );
}
