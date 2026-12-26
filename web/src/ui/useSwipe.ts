import { useRef, useState } from 'react';

const threshold = 64;

// R14.4 - swiping right acts, swiping left does nothing. Pointer events rather
// than a gesture library: one direction, one threshold, no inertia.
export function useSwipeRight(onSwipe: (() => void) | null) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const [offset, setOffset] = useState(0);

  if (!onSwipe) return { offset: 0, handlers: {} };

  return {
    offset,
    handlers: {
      onPointerDown: (event: React.PointerEvent) => {
        start.current = { x: event.clientX, y: event.clientY };
      },
      onPointerMove: (event: React.PointerEvent) => {
        if (!start.current) return;

        const dx = event.clientX - start.current.x;
        const dy = event.clientY - start.current.y;

        // Scrolling the list wins over swiping the row.
        if (Math.abs(dy) > Math.abs(dx)) {
          start.current = null;
          setOffset(0);
          return;
        }
        setOffset(Math.max(0, dx));
      },
      onPointerUp: () => {
        if (offset >= threshold) onSwipe();
        start.current = null;
        setOffset(0);
      },
      onPointerCancel: () => {
        start.current = null;
        setOffset(0);
      },
    },
  };
}
