/** _marks.jsx — the pictures of this page: the line icons a customer can choose, and the mark of each network. */
import { hasIcon } from '../../../icons.jsx';
import { Icon } from '../../kit.jsx';

/** The server's name of a line icon → the app's own drawing of it, or null when the app has none (fingerprint). */
const LINES = { shield_check: 'shield-check', key: 'key-round' };
export const iconOf = (id) => {
  const name = LINES[id] || id;
  return hasIcon(name) ? name : null;
};

const NETWORKS = { google_business: 'store', devto: 'code', hashnode: 'hash' };
/** A network's mark, or the first letter of its name where the app has no drawing of it. */
export function Mark({ network, size = 16 }) {
  const name = NETWORKS[network.id] || network.id;
  // (the icon called x is the cross that closes things, not the network)
  if (name !== 'x' && hasIcon(name)) return <Icon name={name} size={size} />;
  return (
    <span className="wl-letter" aria-hidden="true">
      {network.label.slice(0, 1)}
    </span>
  );
}
