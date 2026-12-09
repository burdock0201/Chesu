import type { PieceId } from '@chesu/engine';

export interface HoverStore {
  getSnapshot: () => PieceId | null;
  set: (pieceId: PieceId | null) => void;
  subscribe: (listener: () => void) => () => void;
}

export function createHoverStore(): HoverStore {
  let current: PieceId | null = null;
  const listeners = new Set<() => void>();

  return {
    getSnapshot: () => current,
    set: (pieceId) => {
      if (current === pieceId) return;
      current = pieceId;
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
