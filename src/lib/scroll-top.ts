import { useLayoutEffect } from 'react';

/**
 * Forces the viewport to the very top immediately across Web browsers and
 * Android Capacitor WebView, even right after keyboard dismissal or async layout.
 */
export function scrollPageToTop(options: { blurActive?: boolean } = {}): () => void {
  if (typeof window === 'undefined') return () => {};

  if (options.blurActive && document.activeElement instanceof HTMLElement) {
    const tag = document.activeElement.tagName.toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') {
      document.activeElement.blur();
    }
  }

  const jumpTop = () => {
    try {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    } catch {
      window.scrollTo(0, 0);
    }
    if (document.documentElement) document.documentElement.scrollTop = 0;
    if (document.body) document.body.scrollTop = 0;
    const scrollingEl = document.scrollingElement;
    if (scrollingEl) scrollingEl.scrollTop = 0;
  };

  jumpTop();

  let userTouched = false;
  const markTouched = () => {
    userTouched = true;
  };
  window.addEventListener('touchstart', markTouched, { passive: true, once: true });
  window.addEventListener('wheel', markTouched, { passive: true, once: true });

  const rafId = window.requestAnimationFrame(() => {
    if (!userTouched) jumpTop();
  });

  // Catch delayed Android WebView keyboard-close resize restoring old scroll offset
  const timerId = window.setTimeout(() => {
    if (!userTouched) jumpTop();
  }, 140);

  return () => {
    window.cancelAnimationFrame(rafId);
    window.clearTimeout(timerId);
    window.removeEventListener('touchstart', markTouched);
    window.removeEventListener('wheel', markTouched);
  };
}

/**
 * Automatically resets scroll position to the top whenever any dependency changes
 * (route switch, login/logout, tab change, sub-view change).
 */
export function useScrollToTop(deps: ReadonlyArray<unknown>, blurActive = true): void {
  useLayoutEffect(() => {
    return scrollPageToTop({ blurActive });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
