'use client';

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { placeTip } from './geometry';

/** What a tooltip says: one strong line, and a quieter line under it. */
export interface TipText {
  main: string;
  note?: string;
}

interface Shown extends TipText {
  x: number;
  y: number;
}

interface Store {
  shown: Shown | null;
  /** The one mounted <Tip /> that draws the tooltip and listens to the page. */
  host: symbol | null;
}

/*
 * One tooltip for the whole page, kept outside React so that any chart can speak through it.
 * Every chart mounts a <Tip />; the first one mounted is the host and the rest draw nothing.
 */
let store: Store = { shown: null, host: null };
const hosts: symbol[] = [];
const watchers = new Set<() => void>();

function change(next: Partial<Store>): void {
  store = { ...store, ...next };
  watchers.forEach((watch) => {
    watch();
  });
}

function subscribe(watch: () => void): () => void {
  watchers.add(watch);
  return () => {
    watchers.delete(watch);
  };
}

/** Show the tooltip for a point on the screen (window coordinates, as in a pointer event). */
export function showTip(text: TipText, x: number, y: number): void {
  change({ shown: { main: text.main, note: text.note, x, y } });
}

export function hideTip(): void {
  if (store.shown) change({ shown: null });
}

type Mark = HTMLElement | SVGElement;

const textOf = (mark: Mark): TipText => ({
  main: mark.dataset.tip ?? '',
  note: mark.dataset.tipNote,
});

/**
 * The floating tooltip. A mark asks for it with `data-tip` (and `data-tip-note` for the second
 * line): it follows the pointer over the mark, and sits above the mark when the keyboard lands on
 * it. A chart that places the tooltip itself (see `showTip`) puts `data-tip-own` on its box.
 */
export function Tip() {
  const [me] = useState(() => Symbol('tip'));
  const hosting = useSyncExternalStore(
    subscribe,
    () => store.host === me,
    () => false,
  );
  // Only the host reads what is shown, so the other charts do not redraw as the pointer moves.
  const shown = useSyncExternalStore(
    subscribe,
    () => (store.host === me ? store.shown : null),
    () => null,
  );
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    hosts.push(me);
    change({ host: hosts[0] ?? null });
    return () => {
      const place = hosts.indexOf(me);
      if (place >= 0) hosts.splice(place, 1);
      change({ host: hosts[0] ?? null, shown: null });
    };
  }, [me]);

  useEffect(() => {
    if (!hosting) return undefined;
    const point = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('[data-tip-own]')) return;
      const mark = target?.closest<Mark>('[data-tip]');
      if (mark?.dataset.tip) showTip(textOf(mark), event.clientX, event.clientY);
      else hideTip();
    };
    const focus = (event: FocusEvent) => {
      const mark = event.target;
      if (!(mark instanceof HTMLElement) || !mark.dataset.tip) return;
      if (!mark.matches(':focus-visible')) return;
      const rect = mark.getBoundingClientRect();
      showTip(textOf(mark), rect.left + rect.width / 2, rect.top);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') hideTip();
    };
    // A link that is followed takes its mark away with it; the tooltip must not stay behind.
    const click = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('a[href]')) hideTip();
    };
    document.addEventListener('pointermove', point);
    document.addEventListener('pointerdown', point);
    document.addEventListener('focusin', focus);
    document.addEventListener('focusout', hideTip);
    document.addEventListener('keydown', key);
    document.addEventListener('click', click);
    window.addEventListener('scroll', hideTip, { passive: true, capture: true });
    return () => {
      document.removeEventListener('pointermove', point);
      document.removeEventListener('pointerdown', point);
      document.removeEventListener('focusin', focus);
      document.removeEventListener('focusout', hideTip);
      document.removeEventListener('keydown', key);
      document.removeEventListener('click', click);
      window.removeEventListener('scroll', hideTip, { capture: true });
    };
  }, [hosting]);

  useLayoutEffect(() => {
    const tip = box.current;
    if (!tip || !shown) return;
    // Measure from the corner, where the window's edge cannot squeeze the text.
    tip.style.left = '0px';
    tip.style.top = '0px';
    const { left, top } = placeTip(
      shown.x,
      shown.y,
      tip.offsetWidth,
      tip.offsetHeight,
      window.innerWidth,
      window.innerHeight,
    );
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  }, [shown]);

  if (!shown) return null;
  return createPortal(
    <div className="tip-float" ref={box}>
      <b>{shown.main}</b>
      {shown.note ? <span>{shown.note}</span> : null}
    </div>,
    document.body,
  );
}
