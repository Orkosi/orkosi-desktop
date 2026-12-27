import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import './task-rail.css';

const small = window.matchMedia('(max-width: 639px)');
function listen(update) {
  small.addEventListener('change', update);
  return () => small.removeEventListener('change', update);
}

// At high zoom navigation occupies a separate view. Never save this temporary state as
// the user's wide-window preference, or leave keyboard focus inside the inactive view.
export function useTaskRail(taskPage, preferredHidden, togglePreference) {
  const narrow = useSyncExternalStore(listen, () => small.matches);
  const compact = narrow && Boolean(taskPage);
  const [openedFor, setOpenedFor] = useState(null);
  const button = useRef(null);
  const open = compact && openedFor === taskPage;
  const toggle = useCallback(() => {
    if (!compact) return togglePreference();
    button.current?.focus();
    setOpenedFor((previous) => (previous === taskPage ? null : taskPage));
  }, [compact, taskPage, togglePreference]);
  useEffect(() => {
    if (!open) return;
    const escape = (event) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('dialog[open]')) toggle();
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [open, toggle]);
  useEffect(() => {
    if (compact && !open && button.current?.closest('.app')?.querySelector('.rail')?.contains(document.activeElement))
      button.current.focus();
    if (!compact && openedFor) setOpenedFor(null);
  }, [compact, open, openedFor]);
  return { compact, button, toggle, hidden: compact ? !open : preferredHidden };
}
