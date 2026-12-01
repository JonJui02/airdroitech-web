'use client';

import { useEffect, useImperativeHandle, useRef, useState, type PointerEvent, type Ref } from 'react';
import { STORY } from './story';
import { StoryPoster } from './StoryPoster';
import type { Inset, World } from './world/createWorld';

/** What the shell tells the scene as the page scrolls. */
export interface StageHandle {
  /** Where the figure should be along the path, in stops (2.5 is mid-bridge). */
  setProgress(at: number): void;
  /** How much of the stage each stop's caption covers. */
  setInsets(insets: readonly Inset[]): void;
}

interface StoryStageProps {
  ref?: Ref<StageHandle>;
  /** The nearest stop: where the illustration's figure stands. */
  index: number;
  /** The visitor tapped or clicked an island. */
  onPick: (stop: number) => void;
  /** Which of Air, Droi, Tech the scene is lighting: 0..2, or -1. */
  onHot: (part: number) => void;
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
 * story itself is the page's text, which scrolls over this box either way.
 *
 * This box never listens for the wheel or for a drag. It only reports a tap
 * on an island; vertical touches are left to the browser
 * (`touch-action: pan-y`), so the page scrolls straight through it.
 */
export function StoryStage({ ref, index, onPick, onHot }: StoryStageProps) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const tagLayer = useRef<HTMLDivElement>(null);
  const world = useRef<World | null>(null);
  const [live, setLive] = useState(false);

  // The world arrives late, so what the shell has said so far is kept for it.
  const progress = useRef(0);
  const insets = useRef<readonly Inset[]>([]);
  const nearest = useRef(index);
  const hotRef = useRef(onHot);
  useEffect(() => {
    nearest.current = index;
    hotRef.current = onHot;
  }, [index, onHot]);

  useImperativeHandle(
    ref,
    () => ({
      setProgress(at) {
        progress.current = at;
        world.current?.setProgress(at);
      },
      setInsets(next) {
        insets.current = next;
        world.current?.setInsets(next);
      },
    }),
    [],
  );

  useEffect(() => {
    const el = box.current;
    const cv = canvas.current;
    const layer = tagLayer.current;
    if (!el || !cv || !layer) return;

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
          tagLayer: layer,
          tags: STORY.map((s) => s.tags),
          start: progress.current,
          reduce: calm.matches,
          dark: isDark(),
          onHot: (part) => hotRef.current(part),
          onReady: () => {
            if (!cancelled) setLive(true);
          },
          onLost: () => {
            if (!cancelled) setLive(false);
          },
        });
        world.current = w;
        w.setInsets(insets.current);
        syncActive();
        syncSize();
        // The visitor may have scrolled on while the chunk loaded.
        w.setProgress(progress.current);
      } catch {
        // No WebGL, or the chunk failed to load: the illustration stays.
        w = null;
        world.current = null;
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
    };
  }, []);

  /* ---------------- pointer: tap an island to walk to it ---------------- */

  const press = useRef<{ x: number; y: number; t: number; id: number } | null>(null);

  const stopUnder = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return world.current?.pick(e.clientX - r.left, e.clientY - r.top) ?? -1;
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
    const stop = stopUnder(e);
    if (stop >= 0) onPick(stop);
  };

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    const stop = stopUnder(e);
    e.currentTarget.style.cursor = stop >= 0 && stop !== nearest.current ? 'pointer' : '';
  };

  return (
    <div
      ref={box}
      className="story-stage"
      data-live={live ? '' : undefined}
      onPointerDown={onDown}
      onPointerUp={onUp}
      onPointerMove={onMove}
      onPointerCancel={() => {
        press.current = null;
      }}
    >
      <StoryPoster at={index} />
      <canvas ref={canvas} className="story-canvas" aria-hidden="true" />
      <div ref={tagLayer} className="story-tags" aria-hidden="true" />
    </div>
  );
}
