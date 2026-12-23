/**
 * r2-exp-marks.jsx — a word with its mark in front, as the website's Explore draws every source, device and browser
 * row: the network's own mark where the server named a brand the app draws (NetworkMark), else a glyph of the kit
 * (the group's door, search or mail; a device's screen; a browser's compass or globe). Which one: r2-exp-model.js.
 *
 *   <Marked of={sourceMarkOf(row)}>{words}</Marked>
 */
import { Icon } from '../../kit.jsx';
import { NetworkMark } from '../../NetworkMark.jsx';

/** @param {{ of: { mark?: string, icon?: string }, children: any }} props */
export function Marked({ of, children }) {
  return (
    <span className="ax-marked">
      {of?.mark ? <NetworkMark id={of.mark} size={14} /> : <Icon name={of?.icon || 'globe'} size={14} />}
      <span>{children}</span>
    </span>
  );
}
