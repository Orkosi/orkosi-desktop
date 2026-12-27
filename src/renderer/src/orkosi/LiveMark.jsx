/**
 * LiveMark.jsx — one word in the bar of Orkosi's place about the live connection (live.js): "Live" while the app
 * hears Orkosi the moment something changes, "Reconnecting" while it does not and the screens fall back to reading
 * now and then. Said once as a status, so a screen reader hears the change too.
 */
import { useLiveState } from './live.js';

export function LiveMark() {
  const { connected } = useLiveState();
  return (
    <span
      className={`chip no-drag ok-live ${connected ? 'chip-ok' : ''}`}
      role="status"
      data-live={connected ? 'on' : 'off'}
      title={
        connected
          ? 'Connected to Orkosi: a task that moves, a message or a notice shows here the moment it happens.'
          : 'The live connection to Orkosi is down. The screens are read again now and then until it is back.'
      }
    >
      <span className="ok-live-dot" aria-hidden="true" />
      {connected ? 'Live' : 'Reconnecting'}
    </span>
  );
}
