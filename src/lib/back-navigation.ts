import { useEffect, useRef } from 'react';

type BackHandlerFn = () => boolean;

interface RegisteredHandler {
  id: number;
  fn: BackHandlerFn;
}

let nextHandlerId = 1;
const handlersStack: RegisteredHandler[] = [];
let rootExitPromptOpenCallback: (() => void) | null = null;
let lastBackTimestamp = 0;

export function registerRootExitPromptCallback(cb: (() => void) | null) {
  rootExitPromptOpenCallback = cb;
}

export function triggerAppBackNavigation(): boolean {
  const now = Date.now();
  // Debounce duplicate events within 120ms (e.g. both native back and popstate firing together)
  if (now - lastBackTimestamp < 120) {
    return true;
  }
  lastBackTimestamp = now;

  // Traverse LIFO (most recently mounted/enabled handler first)
  for (let i = handlersStack.length - 1; i >= 0; i--) {
    try {
      const handled = handlersStack[i].fn();
      if (handled) {
        return true;
      }
    } catch {
      // ignore handler errors
    }
  }

  // Nothing handled the back press -> user is at the root screen -> show Exit Confirmation Modal
  if (rootExitPromptOpenCallback) {
    rootExitPromptOpenCallback();
    return true;
  }

  return false;
}

/**
 * Registers a LIFO back-button handler while `enabled` is true.
 * Return `true` from `handler` if the back action was consumed (e.g. closed modal or stepped back),
 * or `false` to pass to the parent screen.
 */
export function useBackHandler(handler: BackHandlerFn, enabled = true) {
  const handlerRef = useRef<BackHandlerFn>(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!enabled) return;
    const id = nextHandlerId++;
    const entry: RegisteredHandler = {
      id,
      fn: () => handlerRef.current(),
    };
    handlersStack.push(entry);
    return () => {
      const idx = handlersStack.findIndex((h) => h.id === id);
      if (idx !== -1) {
        handlersStack.splice(idx, 1);
      }
    };
  }, [enabled]);
}
