import { useEffect, useRef, useState } from 'react';

const NON_TEXT_INPUT_TYPES = new Set([
  'checkbox',
  'radio',
  'file',
  'button',
  'submit',
  'reset',
  'range',
  'color',
  'hidden',
  'image',
]);

function isEditableElement(el: EventTarget | null): boolean {
  if (!el || !(el instanceof HTMLElement)) return false;
  const tag = el.tagName.toUpperCase();
  if (tag === 'TEXTAREA') return true;
  if (el.isContentEditable) return true;
  if (tag === 'INPUT') {
    const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(type);
  }
  return false;
}

function isMobileOrTouchViewport(): boolean {
  if (typeof window === 'undefined') return false;
  const narrow = window.innerWidth < 1024;
  const coarse =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  return narrow || coarse;
}

function getCurrentViewportHeight(): number {
  if (typeof window === 'undefined') return 0;
  const vv = window.visualViewport?.height;
  return vv && vv > 0 ? Math.min(window.innerHeight, vv) : window.innerHeight;
}

/**
 * Detects whether the mobile virtual keyboard is open across both
 * Web browsers (Chrome / Safari) and Android Capacitor WebView (APK).
 * Hides fixed bottom bars immediately on editable input focus and restores
 * them as soon as focus leaves or the keyboard is dismissed via Back button.
 */
export function useKeyboardOpen(): boolean {
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const baselineHeightRef = useRef<number>(getCurrentViewportHeight());
  const lastWidthRef = useRef<number>(
    typeof window !== 'undefined' ? window.innerWidth : 0,
  );
  const wasShrunkRef = useRef<boolean>(false);
  const blurTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    baselineHeightRef.current = getCurrentViewportHeight();
    lastWidthRef.current = window.innerWidth;

    const clearBlurTimer = () => {
      if (blurTimerRef.current !== null) {
        window.clearTimeout(blurTimerRef.current);
        blurTimerRef.current = null;
      }
    };

    const handleViewportChange = () => {
      if (!isMobileOrTouchViewport()) {
        setKeyboardOpen(false);
        wasShrunkRef.current = false;
        return;
      }

      const currentHeight = getCurrentViewportHeight();
      const currentWidth = window.innerWidth;

      // Reset baseline when device rotates (width changes significantly)
      if (Math.abs(currentWidth - lastWidthRef.current) > 80) {
        lastWidthRef.current = currentWidth;
        baselineHeightRef.current = currentHeight;
        wasShrunkRef.current = false;
        setKeyboardOpen(isEditableElement(document.activeElement));
        return;
      }

      if (currentHeight > baselineHeightRef.current) {
        baselineHeightRef.current = currentHeight;
      }

      const heightDrop = baselineHeightRef.current - currentHeight;

      if (heightDrop > 120) {
        wasShrunkRef.current = true;
        setKeyboardOpen(true);
      } else if (wasShrunkRef.current && heightDrop < 60) {
        // Keyboard was dismissed (e.g. via Android Back / Hide Keyboard button)
        wasShrunkRef.current = false;
        setKeyboardOpen(false);
      }
    };

    const handleFocusIn = (event: FocusEvent) => {
      if (!isMobileOrTouchViewport()) return;
      if (isEditableElement(event.target)) {
        clearBlurTimer();
        setKeyboardOpen(true);
      }
    };

    const handleFocusOut = () => {
      clearBlurTimer();
      blurTimerRef.current = window.setTimeout(() => {
        if (!isEditableElement(document.activeElement)) {
          const heightDrop =
            baselineHeightRef.current - getCurrentViewportHeight();
          if (heightDrop <= 120) {
            wasShrunkRef.current = false;
            setKeyboardOpen(false);
          }
        }
      }, 120);
    };

    window.addEventListener('resize', handleViewportChange, { passive: true });
    window.visualViewport?.addEventListener('resize', handleViewportChange, {
      passive: true,
    });
    document.addEventListener('focusin', handleFocusIn, true);
    document.addEventListener('focusout', handleFocusOut, true);

    return () => {
      clearBlurTimer();
      window.removeEventListener('resize', handleViewportChange);
      window.visualViewport?.removeEventListener('resize', handleViewportChange);
      document.removeEventListener('focusin', handleFocusIn, true);
      document.removeEventListener('focusout', handleFocusOut, true);
    };
  }, []);

  return keyboardOpen;
}
