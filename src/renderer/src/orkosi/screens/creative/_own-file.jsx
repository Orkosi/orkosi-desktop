/**
 * _own-file.jsx — a file of the person's own that a clip starts from: a picture, a clip, a voice recording. It is
 * stored as soon as it is picked, and the request then names it by its key.
 *
 *   POST /api/creative/videos/inputs?product_slug=&app_id=&kind=first_frame|clip|voice_track&file_name=
 *        the body is the file itself; answers { key, url, bytes, seconds, … }
 */
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Icon, fmt, useAct } from '../../kit.jsx';
import { PickFile } from '../brand/_parts.jsx';

const MB = 1024 * 1024;
/** The three kinds the studio takes: the field of the request that names each, and what a file dialog offers. */
export const INPUTS = {
  first_frame: { field: 'source_image_key', accept: 'image/png,image/jpeg,image/webp', words: 'A picture', takes: 'PNG, JPEG or WebP' },
  clip: { field: 'source_clip_key', accept: 'video/mp4,video/quicktime,video/webm', words: 'A video clip', takes: 'MP4, MOV or WebM' },
  voice_track: {
    field: 'voice_track_key',
    accept: 'audio/*,video/mp4,video/webm',
    words: 'A voice recording',
    takes: 'MP3, WAV, M4A or OGG',
  },
};
const rowOf = (inputs, kind) => (inputs || []).find((i) => i.kind === kind);
const maxOf = (inputs, kind) => Number(rowOf(inputs, kind)?.max_bytes) || Infinity;

/** "MP4, MOV or WebM, up to 48 MB" */
export function takesWords(inputs, kind) {
  const max = maxOf(inputs, kind);
  return `${rowOf(inputs, kind)?.accepts || INPUTS[kind].takes}${max < Infinity ? `, up to ${Math.round(max / MB)} MB` : ''}`;
}

/** The button that picks a file of one kind and stores it. `onStored` is given what the server kept, with its name. */
export function StoreFile({ kind, inputs, label, disabled, onStored }) {
  const { product, toast } = useOrkosi();
  const { run, busy } = useAct();
  const store = async (file) => {
    const out = await run(() =>
      api.sendBody('/creative/videos/inputs', file, { product_slug: product.slug, app_id: product.appId, kind, file_name: file.name }),
    );
    if (out) await onStored({ ...itemOf(out), name: file.name });
  };
  return (
    <PickFile
      small
      label={busy ? 'Storing your file…' : label}
      accept={INPUTS[kind].accept}
      max={maxOf(inputs, kind)}
      disabled={disabled || busy}
      onFile={store}
      onTooBig={() => toast(`${INPUTS[kind].words} can be up to ${Math.round(maxOf(inputs, kind) / MB)} MB.`)}
    />
  );
}

/** One file a clip needs: what it is, the file once it is stored, and the way to take it back. */
export function OwnFile({ kind, inputs, label, hint, value, onChange }) {
  return (
    <div className="ok-field" role="group" aria-label={label}>
      <span className="ok-field-label">{label}</span>
      <div className="cr-bar">
        {value && (
          <span className="cr-own">
            <Icon name="circle-check" size={14} /> <span className="cr-own-name">{value.name}</span>
            <span className="muted">
              {[value.seconds > 0 && `${Math.round(value.seconds)} s`, value.bytes > 0 && fmt.bytes(value.bytes)]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </span>
        )}
        <StoreFile kind={kind} inputs={inputs} label={value ? 'Pick another file' : 'Pick a file'} onStored={onChange} />
        {value && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => onChange(null)}>
            Take it away
          </button>
        )}
      </div>
      <span className="muted">
        {hint ? `${hint} ` : ''}
        {takesWords(inputs, kind)}.
      </span>
    </div>
  );
}
