import { useEffect, useRef } from "react";

const EDGE = 24; // The phone's own back gesture starts this close to the side of the screen.
const SLOP = 8;
const FLICK = 0.4; // px per ms

/** Offset while dragging: follows the finger up to `max`, then drags behind it. */
export function resist(offset: number, min: number, max: number) {
  if (offset > max) return max + (offset - max) * 0.15;
  if (offset < min) return min + (offset - min) * 0.15;
  return offset;
}

/** Which way a finished drag counts: -1 left, 1 right, 0 not far or fast enough. A flick back cancels. */
export function swipeWay(dx: number, velocity: number, need: number): -1 | 0 | 1 {
  const way = dx < 0 ? -1 : 1;
  if (Math.abs(velocity) > FLICK) return Math.sign(velocity) === way ? way : 0;
  return Math.abs(dx) >= need ? way : 0;
}

type Start = { id: number; x: number; y: number; lastX: number; lastT: number; velocity: number; on: boolean };

/**
 * Sideways drags with a finger, phone layout only. The element needs `touch-pan-y`: the browser then keeps
 * up-and-down drags for scrolling and pull to refresh, and cancels ours as soon as it takes one.
 */
export function useSwipe({ onMove, onEnd }: { onMove: (dx: number) => void; onEnd: (dx: number, velocity: number) => void }) {
  const start = useRef<Start | null>(null);
  const swiped = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  function finish(e: React.PointerEvent, cancelled: boolean) {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    start.current = null;
    if (!s.on) return;
    // Lifting the finger must not also tap what is under it.
    timer.current = setTimeout(() => (swiped.current = false), 50);
    // A finger that stopped before lifting isn't a flick.
    onEnd(cancelled ? 0 : e.clientX - s.x, cancelled || e.timeStamp - s.lastT > 80 ? 0 : s.velocity);
  }

  return {
    onPointerDown(e: React.PointerEvent) {
      if (e.pointerType === "mouse" || !e.isPrimary || matchMedia("(min-width: 64rem)").matches) return;
      if (e.clientX < EDGE || e.clientX > innerWidth - EDGE) return;
      // Dialogs opened from a card are inside it, and dragging in a field moves its cursor.
      if ((e.target as Element).closest("dialog, input, textarea, select")) return;
      clearTimeout(timer.current);
      swiped.current = false;
      start.current = { id: e.pointerId, x: e.clientX, y: e.clientY, lastX: e.clientX, lastT: e.timeStamp, velocity: 0, on: false };
    },
    onPointerMove(e: React.PointerEvent) {
      const s = start.current;
      if (!s || s.id !== e.pointerId) return;
      const dx = e.clientX - s.x;
      if (!s.on) {
        const dy = Math.abs(e.clientY - s.y);
        if (Math.abs(dx) < SLOP && dy < SLOP) return;
        if (Math.abs(dx) <= dy) {
          start.current = null;
          return;
        }
        s.on = true;
        swiped.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
      }
      if (e.timeStamp > s.lastT) s.velocity = (e.clientX - s.lastX) / (e.timeStamp - s.lastT);
      s.lastX = e.clientX;
      s.lastT = e.timeStamp;
      onMove(dx);
    },
    onPointerUp: (e: React.PointerEvent) => finish(e, false),
    onPointerCancel: (e: React.PointerEvent) => finish(e, true),
    onClickCapture(e: React.MouseEvent) {
      if (!swiped.current) return;
      swiped.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}
