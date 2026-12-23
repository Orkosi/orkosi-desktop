/**
 * _body-field.jsx: the text of a campaign or a template (Markdown or HTML source), with a picture put where the
 * cursor is: one of the computer, or one the product already has.
 * Routes: POST /email-marketing/images, GET /marketing/media-library.
 */
import { useEffect, useRef, useState } from 'react';
import { api, itemOf, listOf, totalOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Empty, Icon, Load, Modal, Picture, useAct, useLoad } from '../../kit.jsx';
import { FileButton, Pager, Text } from './_parts.jsx';
import { altFromFileName, insertAt, pictureText } from './_picture-words.js';

const TYPES = 'image/jpeg,image/png,image/gif,image/webp';
const MOST = 10 * 1024 * 1024;
const PAGE = 24;

export function BodyField({ html, value, onChange, ...rest }) {
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const [picking, setPicking] = useState(false);
  const area = useRef(null);
  const caret = useRef(null);
  // (an upload takes a moment and the person may go on writing: the picture goes into the text as it is then)
  const latest = useRef(value);
  latest.current = value;
  useEffect(() => {
    if (caret.current === null || !area.current) return;
    area.current.focus();
    area.current.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [value]);

  const insert = (item) => {
    const snippet = pictureText(item, html);
    if (!snippet) {
      toast('This picture has no public address, so an e-mail cannot show it.');
      return;
    }
    const text = latest.current;
    const el = area.current;
    const out = insertAt(text, snippet, el?.selectionStart ?? text.length, el?.selectionEnd ?? text.length, !html);
    caret.current = out.caret;
    onChange(out.text);
  };
  const upload = async (file) => {
    if (!TYPES.split(',').includes(file.type)) return toast('A picture in an e-mail is a JPEG, PNG, GIF or WebP file.');
    if (file.size > MOST) return toast('A picture can be at most 10 MB.');
    const stored = itemOf(await run(() => api.upload('/email-marketing/images', [{ field: 'file', file }])));
    if (stored) insert({ url: stored.url, alt: altFromFileName(file.name) });
  };

  return (
    <>
      <Text {...rest} mono={html} value={value} onChange={onChange} ref={area} />
      <div className="em-bar">
        <FileButton accept={TYPES} disabled={busy} onFile={upload}>
          {busy ? 'Uploading' : 'Upload picture'}
        </FileButton>
        <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setPicking(true)}>
          <Icon name="images" /> Pick from your media
        </button>
      </div>
      {picking && (
        <Library
          onClose={() => setPicking(false)}
          onPick={(item) => {
            setPicking(false);
            insert(item);
          }}
        />
      )}
    </>
  );
}

function Library({ onClose, onPick }) {
  const { product } = useOrkosi();
  const [offset, setOffset] = useState(0);
  const state = useLoad(
    () => api.get('/marketing/media-library', { product_slug: product?.slug, type: 'image', limit: PAGE, offset }),
    [product?.slug, offset],
  );
  const rows = listOf(state.data);
  return (
    <Modal title="Pick from your media" hint="Images this product already has. Pick one to use it." wide onClose={onClose}>
      <Load state={state} isEmpty={() => !rows.length && !offset} empty={<Empty icon="images" title="No images yet" />}>
        {(body) => (
          <>
            <div className="em-media">
              {rows.map((item) => (
                <button key={item.id} type="button" className="em-media-item" onClick={() => onPick(item)}>
                  <Picture src={item.url} alt="" fallback={<Icon name="image" />} />
                  <span>{item.label || item.alt || 'Image'}</span>
                </button>
              ))}
            </div>
            <Pager offset={offset} limit={PAGE} shown={rows.length} total={totalOf(body)} onOffset={setOffset} />
          </>
        )}
      </Load>
    </Modal>
  );
}
