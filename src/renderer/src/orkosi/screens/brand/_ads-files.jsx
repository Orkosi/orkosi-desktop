/**
 * _ads-files.jsx — the files of the ads' look: a mascot, a pattern or pictures of the person's own, added from this
 * computer or, for a mascot, drawn from an idea.
 *
 *   POST   /api/marketing/look/files                      a form: `file`, with `product_slug` and `kind`
 *   DELETE /api/marketing/look/files?product_slug=&key=
 *   GET    /api/marketing/look/mascot/estimate · POST /mascot { idea } · POST /mascot/keep { generation_id, index }
 *   GET    /api/creative/images/:id                       the mascot while it is drawn
 */
import { useEffect, useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Field, Icon, Modal, Panel, Picture, useAct, useLoad } from '../../kit.jsx';
import { PickFile, credits, useCanEdit } from './_parts.jsx';
import { isDeleted } from './r2-brand-answers.js';

/** @param {{ desk: any, busy: boolean, run: Function, confirm: Function, onDesk: (out: any) => void }} props */
export function Files({ desk, busy, run, confirm, onDesk }) {
  const { product, toast } = useOrkosi();
  const canEdit = useCanEdit();
  const [mascot, setMascot] = useState(false);
  const [kind, setKind] = useState(desk.file_kinds[0]?.id);
  const picked = desk.file_kinds.find((k) => k.id === kind);
  const limits = desk.limits || {};
  const full = Boolean(limits.files) && desk.files.length >= limits.files;

  const add = async (file) => {
    // (a drawing has a smaller limit of its own than a photograph)
    const most = /\.(svg|json)$/i.test(file.name) ? limits.drawing_bytes : limits.image_bytes;
    if (most && file.size > most) {
      toast(`This file is too large: at most ${most >= 1048576 ? `${Math.round(most / 1048576)} MB` : `${Math.round(most / 1024)} KB`}.`);
      return;
    }
    onDesk(
      await run(
        () => api.upload('/marketing/look/files', [{ field: 'file', file }], { product_slug: product.slug, kind }),
        'Added to your look.',
      ),
    );
  };
  const remove = async (file) => {
    if (!(await confirm({ title: `Remove ${file.name}?`, body: 'The next ads are drawn without it.', yes: 'Remove', danger: true })))
      return;
    const gone = await run(() => api.del('/marketing/look/files', { product_slug: product.slug, key: file.key }), 'Removed.');
    if (!gone) return;
    // (the server says only that the file is gone, `{ data: { id }, meta: { deleted } }`: the desk is read again)
    onDesk(isDeleted(gone) ? await run(() => api.get('/marketing/look', { product_slug: product.slug })) : gone);
  };
  return (
    <Panel
      title="Files of the look"
      hint="A mascot, a pattern or pictures of your own, used as they are."
      actions={
        <button type="button" className="btn" disabled={!canEdit} onClick={() => setMascot(true)}>
          <Icon name="sparkles" /> Create a mascot
        </button>
      }
    >
      <div className="bk-bar">
        <select
          className="input bk-kind"
          value={kind}
          disabled={!canEdit}
          aria-label="Kind of file"
          onChange={(e) => setKind(e.target.value)}
        >
          {desk.file_kinds.map((k) => (
            <option key={k.id} value={k.id}>
              {k.label}
            </option>
          ))}
        </select>
        <PickFile label="Add a file" accept={picked?.accept} max={Infinity} disabled={busy || !canEdit || full} onFile={add} />
        <span className="muted">{full ? `A look holds up to ${limits.files} files.` : picked?.hint}</span>
      </div>
      {desk.files.length > 0 && (
        <div className="bk-cards">
          {desk.files.map((f) => (
            <div key={f.key} className="bk-media">
              <Picture src={f.url} alt={f.name} className="bk-media-picture" fit="contain" fallback={<Icon name="file-image" />} />
              <span className="bk-media-words">
                {f.name}
                <span className="muted">{desk.file_kinds.find((k) => k.id === f.kind)?.label}</span>
                <button type="button" className="btn btn-sm" disabled={busy || !canEdit} onClick={() => remove(f)}>
                  Remove
                </button>
              </span>
            </div>
          ))}
        </div>
      )}
      {mascot && (
        <Mascot
          onClose={() => setMascot(false)}
          onKept={(out) => {
            setMascot(false);
            onDesk(out);
          }}
        />
      )}
    </Panel>
  );
}

/** A mascot drawn from an idea: the price first, the picture when it is there, kept only when the person says so. */
function Mascot({ onClose, onKept }) {
  const { product } = useOrkosi();
  const { run, busy } = useAct();
  const [idea, setIdea] = useState('');
  const [row, setRow] = useState(null);
  const price = useLoad(() => api.get('/marketing/look/mascot/estimate', { product_slug: product.slug }).then(itemOf), [product.slug]);
  const drawing = row && (row.status === 'queued' || row.status === 'running');
  useEffect(() => {
    if (!drawing) return undefined;
    const timer = setInterval(
      () =>
        api.get(`/creative/images/${seg(row.id)}`).then(
          (b) => setRow(itemOf(b)),
          () => {},
        ),
      2500,
    );
    return () => clearInterval(timer);
  }, [drawing, row?.id]);
  const picture = row?.status === 'succeeded' ? row.outputs?.find((o) => o.url) : null;
  const cost = Number(price.data?.credits) > 0 ? `up to ${credits(price.data.credits)}` : '';
  const draw = async () => {
    const text = idea.replace(/\s+/g, ' ').trim();
    const out = await run(() => api.post('/marketing/look/mascot', { product_slug: product.slug, ...(text ? { idea: text } : {}) }));
    if (out) setRow(itemOf(out));
  };
  const keep = async () => {
    const out = await run(
      () => api.post('/marketing/look/mascot/keep', { product_slug: product.slug, generation_id: row.id, index: picture.index || 0 }),
      'Your mascot is part of the look.',
    );
    if (out) onKept(out);
  };
  return (
    <Modal
      title="Create a mascot"
      hint="A character of your brand, drawn in your colours. Nothing joins your look until you keep it."
      yes={picture ? 'Keep it' : `Draw it${cost ? `, ${cost}` : ''}`}
      busy={busy}
      disabled={Boolean(drawing) || price.loading}
      onClose={onClose}
      onSubmit={picture ? keep : draw}
    >
      {drawing ? (
        <p role="status">
          <Icon name="loader-circle" className="spin" /> {row.status === 'queued' ? 'Waiting for a free slot' : 'Drawing your mascot'}
        </p>
      ) : picture ? (
        <>
          <Picture src={picture.url} alt="Your mascot" size={240} fit="contain" />
          <div className="bk-bar">
            <button type="button" className="btn btn-sm" disabled={busy} onClick={draw}>
              Draw another{cost ? `, ${cost}` : ''}
            </button>
          </div>
        </>
      ) : (
        <>
          {row && <p>{row.error_message || 'It could not be drawn. Try again.'}</p>}
          <Field label="Your idea" hint="Leave it empty and Orkosi thinks of one from your business.">
            <input
              className="input"
              value={idea}
              maxLength={300}
              placeholder="A seagull with a coffee cup"
              onChange={(e) => setIdea(e.target.value)}
            />
          </Field>
        </>
      )}
    </Modal>
  );
}
