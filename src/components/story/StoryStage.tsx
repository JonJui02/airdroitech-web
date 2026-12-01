'use client';

import { useEffect, useImperativeHandle, useRef, useState, type PointerEvent, type Ref } from 'react';
import { StoryPoster } from './StoryPoster';
import type { Inset, SpotElement, World } from './world/createWorld';

/** What the shell tells the scene, and asks of it. */
export interface StageHandle {
  /** Where the figure should be along the path, in stops (2.5 is mid-bridge). */
  setProgress(at: number, cut?: boolean): void;
  /** How much of the stage each stop's heading covers. */
  setInsets(insets: readonly Inset[]): void;
  /** The labels to pin over the islands' objects. */
  setSpots(spots: readonly SpotElement[]): void;
  /** Ring the object under the visitor's pointer or focus; null clears it. */
  setHot(stop: number, id: string | null): void;
  /**
   * Walk the figure into an object. Settles when the page can change, or at
   * once where there is no scene to walk in.
   */
  enter(stop: number, id: string): Promise<void>;
  /**
   * Walk the figure back out of an object, for a visitor returning. Waits for
   * the scene if it has not loaded yet; settles at once if it never will.
   */
  leave(stop: number, id: string): Promise<void>;
  /** Puts the island back as it was, if a walk in led nowhere. */
  restore(): void;
}

interface StoryStageProps {
  ref?: Ref<StageHandle>;
  /** The nearest stop: where the illustration's figure stands. */
  index: number;
  /** The figure is nearest a different island. */
  onNear: (stop: number) => void;
  /** The visitor tapped or clicked an island. */
  onPick: (stop: number) => void;
  /** The pointer is over an object on the island in play, or has left it. */
  onSpotHover: (stop: number, id: string | null) => void;
  /** The visitor pressed an object. `touch` is true for a finger. */
  onSpotPress: (stop: number, id: string, touch: boolean) => void;
  /** The visitor tapped the scene where there is nothing to press. */
  onBlank: () => void;
}

/** A press that moves less than this, and is this short, is a tap. */
const TAP_PX = 10;
const TAP_MS = 600;

/**
 * The stage: the pinned box the story's scene is drawn in.
 *
 * The served HTML holds the illustration (StoryPoster). After hydration this
 * fetches the three.js world in its own chunk and, on its first frame, swaps
 * the canvas in. If WebGL is unavailable the illustration simply stays, and
 * if the context is lost it comes back until the browser restores it. The
 * story's text and controls are the page's own, over this box, either way.
 *
 * Until the world has loaded, and wherever it cannot, this box still reports
 * the nearest stop from the scroll position, so the page works the same.
 *
 * This box never listens for the wheel or for a drag. It only reports a tap
 * on an island; vertical touches are left to the browser
 * (`touch-action: pan-y`), so the page scrolls straight through it.
 */
export function StoryStage({ ref, index, onPick, onNear, onSpotHover, onSpotPress, onBlank }: StoryStageProps) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const world = useRef<World | null>(null);
  const [live, setLive] = useState(false);

  // The world arrives late, so what the shell has said so far is kept for it.
  const progress = useRef(0);
  const insets = useRef<readonly Inset[]>([]);
  const spots = useRef<readonly SpotElement[]>([]);
  const nearest = useRef(index);
  const nearRef = useRef(onNear);
  useEffect(() => {
    nearest.current = index;
    nearRef.current = onNear;
  }, [index, onNear]);
  /** A walk out asked for before the scene had loaded. */
  const pendingLeave = useRef<{ stop: number; id: string; settle: () => void } | null>(null);
  /** The scene will not load: nothing to wait for. */
  const failed = useRef(false);

  useImperativeHandle(
    ref,
    () => ({
      setProgress(at, cut) {
        progress.current = at;
        world.current?.setProgress(at, cut);
        // Without a scene, the scroll alone says which stop is nearest. After
        // a jump, say so at once rather than on the scene's next frame, so a
        // stop reached by Tab is on show as focus lands in it.
        if (!world.current || cut) nearRef.current(Math.round(at));
      },
      setInsets(next) {
        insets.current = next;
        world.current?.setInsets(next);
      },
      setSpots(next) {
        spots.current = next;
        world.current?.setSpots(next);
      },
      setHot(stop, id) {
        world.current?.setHot(stop, id);
      },
      enter(stop, id) {
        return world.current ? world.current.enter(stop, id) : Promise.resolve();
      },
      leave(stop, id) {
        if (world.current) return world.current.leave(stop, id);
        if (failed.current) return Promise.resolve();
        return new Promise<void>((settle) => {
          pendingLeave.current?.settle();
          pendingLeave.current = { stop, id, settle };
        });
      },
      restore() {
        world.current?.restore();
      },
    }),
    [],
  );

  useEffect(() => {
    const el = box.current;
    const cv = canvas.current;
    if (!el || !cv) return;

    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    const osDark = window.matchMedia('(prefers-color-scheme: dark)');
    const root = document.documentElement;
    const isDark = () => {
      const chosen = root.getAttribute('data-theme');
      return chosen === 'dark' || (chosen !== 'light' && osDark.matches);
    };

    let cancelled = false;
    let onScreen = true;
    let w: World | null = null;

    const syncActive = () => w?.setActive(onScreen && !document.hidden);
    const syncTheme = () => w?.setDark(isDark());
    const syncCalm = () => w?.setReduce(calm.matches);
    const syncSize = () => {
      const r = el.getBoundingClientRect();
      w?.resize(r.width, r.height);
    };

    const start = async () => {
      try {
        const { createWorld } = await import('./world/createWorld');
        if (cancelled) return;
        w = createWorld({
          canvas: cv,
          start: progress.current,
          reduce: calm.matches,
          dark: isDark(),
          onNear: (stop) => nearRef.current(stop),
          onReady: () => {
            if (!cancelled) setLive(true);
          },
          onLost: () => {
            if (!cancelled) setLive(false);
          },
        });
        world.current = w;
        syncActive();
        syncSize();
        w.setInsets(insets.current);
        w.setSpots(spots.current);
        // The visitor may have scrolled on while the chunk loaded.
        w.setProgress(progress.current, true);
        const walkOut = pendingLeave.current;
        pendingLeave.current = null;
        if (walkOut) void w.leave(walkOut.stop, walkOut.id).then(walkOut.settle);
      } catch {
        // No WebGL, or the chunk failed to load: the illustration stays.
        w = null;
        world.current = null;
        failed.current = true;
        pendingLeave.current?.settle();
        pendingLeave.current = null;
      }
    };

    // After first paint and out of the way of hydration. Safari has no
    // requestIdleCallback.
    const hasIdle = typeof window.requestIdleCallback === 'function';
    const idle = hasIdle
      ? window.requestIdleCallback(() => void start(), { timeout: 1200 })
      : window.setTimeout(() => void start(), 1);

    const sizes = new ResizeObserver(syncSize);
    sizes.observe(el);
    const sight = new IntersectionObserver((entries) => {
      onScreen = entries.some((e) => e.isIntersecting);
      syncActive();
    });
    sight.observe(el);
    const theme = new MutationObserver(syncTheme);
    theme.observe(root, { attributes: true, attributeFilter: ['data-theme'] });

    document.addEventListener('visibilitychange', syncActive);
    osDark.addEventListener('change', syncTheme);
    calm.addEventListener('change', syncCalm);

    return () => {
      cancelled = true;
      if (hasIdle) window.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
      sizes.disconnect();
      sight.disconnect();
      theme.disconnect();
      document.removeEventListener('visibilitychange', syncActive);
      osDark.removeEventListener('change', syncTheme);
      calm.removeEventListener('change', syncCalm);
      w?.dispose();
      world.current = null;
      pendingLeave.current?.settle();
      pendingLeave.current = null;
    };
  }, []);

  /* ---------------- pointer: the objects on the island, and the islands ---------------- */

  const press = useRef<{ x: number; y: number; t: number; id: number } | null>(null);
  /** The object the mouse is over, so a hover is reported only when it changes. */
  const over = useRef<string | null>(null);

  const stopUnder = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return world.current?.pick(e.clientX - r.left, e.clientY - r.top) ?? -1;
  };

  const spotUnder = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return world.current?.pickSpot(e.clientX - r.left, e.clientY - r.top) ?? null;
  };

  const hover = (stop: number, id: string | null) => {
    const key = id === null ? null : `${stop}:${id}`;
    if (key === over.current) return;
    over.current = key;
    onSpotHover(stop, id);
  };

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    press.current = { x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId };
  };

  const onUp = (e: PointerEvent<HTMLDivElement>) => {
    const p = press.current;
    press.current = null;
    if (!p || p.id !== e.pointerId) return;
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) >= TAP_PX || e.timeStamp - p.t >= TAP_MS) return;
    // An object on this island first; failing that, another island to walk to.
    const spot = spotUnder(e);
    if (spot) {
      onSpotPress(spot.stop, spot.id, e.pointerType !== 'mouse');
      return;
    }
    const stop = stopUnder(e);
    if (stop >= 0 && stop !== nearest.current) onPick(stop);
    else onBlank();
  };

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    const spot = spotUnder(e);
    hover(spot ? spot.stop : nearest.current, spot ? spot.id : null);
    const stop = spot ? -1 : stopUnder(e);
    e.currentTarget.style.cursor = spot || (stop >= 0 && stop !== nearest.current) ? 'pointer' : '';
  };

  return (
    <div
      ref={box}
      className="story-stage"
      data-live={live ? '' : undefined}
      onPointerDown={onDown}
      onPointerUp={onUp}
      onPointerMove={onMove}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') hover(nearest.current, null);
      }}
      onPointerCancel={() => {
        press.current = null;
      }}
    >
      <StoryPoster at={index} />
      <canvas ref={canvas} className="story-canvas" aria-hidden="true" />
    </div>
  );
}
