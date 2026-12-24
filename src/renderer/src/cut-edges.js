/**
 * cut-edges.js — a list that scrolls under what stands above and below it: the left bar between the product at its
 * top and the steps and the account at its foot, a conversation under its tabs. When the list runs under one of
 * those edges, the edge is marked with a line, so a row cut by it reads as the list scrolling and never as text
 * lying under the card or the header.
 */
import { useEffect, useState } from 'react';

const NONE = { top: false, bottom: false };

/** Which edges the scrolled list runs under. */
export function cutEdges({ scrollTop, scrollHeight, clientHeight }) {
  return { top: scrollTop > 1, bottom: scrollHeight - clientHeight - scrollTop > 1 };
}

/** The classes of the frame for `edges`. */
export function cutClass(edges) {
  return [edges.top ? 'cut-top' : '', edges.bottom ? 'cut-bottom' : ''].filter(Boolean).join(' ');
}

/** `[ref, edges]`: give `ref` to the scrolling element; `edges` follows its scroll, its size and its content. */
export function useCutEdges() {
  const [node, setNode] = useState(null);
  const [edges, setEdges] = useState(NONE);
  useEffect(() => {
    if (!node) return undefined;
    const look = () =>
      setEdges((was) => {
        const now = cutEdges(node);
        return was.top === now.top && was.bottom === now.bottom ? was : now;
      });
    look();
    node.addEventListener('scroll', look, { passive: true });
    const sizes = new ResizeObserver(look);
    sizes.observe(node);
    const content = new MutationObserver(look);
    content.observe(node, { childList: true, subtree: true, characterData: true });
    return () => {
      node.removeEventListener('scroll', look);
      sizes.disconnect();
      content.disconnect();
    };
  }, [node]);
  return [setNode, edges];
}
