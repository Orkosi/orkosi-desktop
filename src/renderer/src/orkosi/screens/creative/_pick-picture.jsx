/**
 * _pick-picture.jsx — one of the pictures already made for the product, or one from this computer: the first frame of a clip, or the product a
 * presenter holds.
 *
 *   GET /api/media?product_slug=&kind=generated&limit=24
 *   and for a picture from this computer, the route of _own-file.jsx
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Load, Modal, Picture, useLoad } from '../../kit.jsx';
import { StoreFile, takesWords } from './_own-file.jsx';
import { Tiles } from './_parts.jsx';

export function PickPicture({ label, value, inputs, onChange, none = 'Nothing picked: the clip starts from the brief.' }) {
  const { go } = useOrkosi();
  const [open, setOpen] = useState(false);
  return (
    <div className="ok-field">
      <span className="ok-field-label">{label}</span>
      <div className="cr-bar">
        {value ? (
          <Picture src={value.url} alt={value.title || 'The picture you picked'} size={56} />
        ) : (
          <span className="muted">{none}</span>
        )}
        <button type="button" className="btn btn-sm" onClick={() => setOpen(true)}>
          {value ? 'Pick another' : 'Pick a picture'}
        </button>
        <StoreFile
          kind="first_frame"
          inputs={inputs}
          label="Use one from this computer"
          onStored={(file) => onChange({ key: file.key, url: file.url, title: file.name })}
        />
        {value && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => onChange(null)}>
            Take it away
          </button>
        )}
      </div>
      <span className="muted">From this computer: {takesWords(inputs, 'first_frame')}.</span>
      {open && (
        <Modal title="Pick a picture" hint="The pictures you made with Orkosi and kept." wide onClose={() => setOpen(false)}>
          <Pictures
            onPick={(item) => {
              onChange(item);
              setOpen(false);
            }}
            onMake={() => go('image-generation')}
          />
        </Modal>
      )}
    </div>
  );
}

function Pictures({ onPick, onMake }) {
  const { product } = useOrkosi();
  const media = useLoad(() => api.get('/media', { product_slug: product.slug, kind: 'generated', limit: 24 }), [product.slug]);
  return (
    <Load
      state={media}
      isEmpty={(b) => !listOf(b, 'items').length}
      empty={
        <div className="cr-bar">
          <span className="muted">No picture made yet.</span>
          <button type="button" className="btn btn-sm" onClick={onMake}>
            Make one
          </button>
        </div>
      }
    >
      {(b) => {
        const items = listOf(b, 'items');
        return (
          <Tiles
            small
            label="Pictures"
            onPick={(id) => onPick(items.find((m) => m.id === id))}
            items={items.map((m) => ({ id: m.id, label: m.alt_text || m.title || 'Picture', picture: m.url }))}
          />
        );
      }}
    </Load>
  );
}
