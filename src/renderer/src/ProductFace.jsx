import { useState } from 'react';
import { Icon, Mark } from './icons.jsx';

export default function ProductFace({ product, origin, compact = false }) {
  const [failed, setFailed] = useState('');
  if (!product) return compact ? <Mark size={20} /> : <Icon name="folder" size={20} />;
  const source = String(product.logo_path || product.logo_url || product.favicon_path || '');
  const url = /^https?:/i.test(source) ? source : source.startsWith('/') ? origin + source : '';
  if (url && failed !== url) return <img className="nav-mark" src={url} alt="" onError={() => setFailed(url)} />;
  const words = (product.name?.trim() || product.slug || '?').split(/[\s_-]+/u);
  const initials = words
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join('')
    .toUpperCase();
  if (compact) return <span className="nav-mark-letter" aria-hidden="true" data-initial={initials} />;
  return (
    <span className="agent-letter" aria-hidden="true">
      {initials}
    </span>
  );
}
