/**
 * _card-preview.jsx — a card with the person's words on it, drawn again a moment after they stop typing. The card
 * before stays until the next one arrives. Free, and nothing is kept.
 *
 *   POST /api/media/studio/render?format=png      { product_slug, variant, theme, copy, background } answers the picture
 */
import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { Icon } from '../../kit.jsx';

const WAIT = 400;

/** @param {{ request: object, label: string, width: number, height: number }} props */
export function CardPreview({ request, label, width, height }) {
  const [shown, setShown] = useState(null); // { url, words }
  const [drawing, setDrawing] = useState(true);
  const [error, setError] = useState('');
  const key = JSON.stringify(request);
  useEffect(() => {
    let current = true;
    setDrawing(true);
    const timer = setTimeout(() => {
      api
        .drawn('/media/studio/render', JSON.parse(key), { format: 'png' })
        .then((file) => {
          if (!current) return;
          setShown({ url: URL.createObjectURL(new Blob([file.data], { type: file.type })) });
          setError('');
        })
        .catch((err) => current && setError(err.message))
        .finally(() => current && setDrawing(false));
    }, WAIT);
    return () => {
      current = false; // (an answer to words that were changed meanwhile is not shown)
      clearTimeout(timer);
    };
  }, [key]);
  useEffect(() => () => void (shown && URL.revokeObjectURL(shown.url)), [shown]);
  return (
    <div className="bk-live" aria-busy={drawing}>
      <div className="bk-live-ground">
        {shown ? (
          <img src={shown.url} alt={`${label} with your words`} className={drawing ? 'is-old' : ''} />
        ) : (
          <Icon name={drawing ? 'loader-circle' : 'image'} size={22} className={drawing ? 'spin' : ''} />
        )}
      </div>
      <p className="muted" role="status">
        {error || (drawing ? 'Drawing it with your words…' : `${label}, ${width} × ${height}. It is saved exactly like this.`)}
      </p>
    </div>
  );
}
