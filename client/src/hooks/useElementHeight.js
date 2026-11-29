import { useEffect, useState } from 'react';

/**
 * Observes an element's height (used to pad the map above bottom sheets).
 * Returns [callbackRef, height] so it also works for elements that mount later.
 */
export function useElementHeight() {
  const [el, setEl] = useState(null);
  const [h, setH] = useState(0);
  useEffect(() => {
    if (!el) { setH(0); return undefined; }
    const ro = new ResizeObserver(() => setH(Math.round(el.getBoundingClientRect().height)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, h];
}
