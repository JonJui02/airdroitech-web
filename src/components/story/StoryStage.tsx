'use client';

import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { STORY } from './story';
import { StoryPoster } from './StoryPoster';
import type { World } from './world/createWorld';

interface StoryStageProps {
  /** The current stop. */
  index: number;
  /** The visitor tapped or clicked an island. */
  onPick: (stop: number) => void;
  /** The visitor swiped: 1 is forward, -1 is back. */
  onStep: (dir: 1 | -1) => void;
  /** Which of Air, Droi, Tech the scene is lighting: 0..2, or -1. */
  onHot: (part: number) => void;
}

/** The caption sits over the canvas from this size up. Matches globals.css. */
const OVERLAY = '(min-width: 1024px) and (min-height: 480px)';

/** A drag this long, and mostly sideways, is a swipe. */
const SWIPE_PX = 48;
/** A press that moves less than this, and is this short, is a tap. */
const TAP_PX = 10;
const TAP_MS = 600;

/**
 * The stage: the box the story's scene is drawn in.
 *
 * The served HTML holds the illustration (StoryPoster). After hydration this
 * fetches the three.js world in its own chunk and, on its first frame, swaps
 * the canvas in. If WebGL is unavailable, or the context is lost later, the
 * illustration simply stays: every control lives outside this box and keeps
 * working.
 *
 * Pointer input here is an extra, never the only way: tap an island to walk
 * to it, swipe sideways to step. Vertical touches are left to the browser
 * (`touch-action: pan-y`), so nothing here captures a scroll.
 */
export function StoryStage({ index, onPick, onStep, onHot }: StoryStageProps) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const tagLayer = useRef<HTMLDivElement>(null);
  const world = useRef<World | null>(null);
  const [live, setLive] = useState(false);

  // The world outlives renders, so it reads the latest values through refs.
  const latest = useRef(index);
  const hotRef = useRef(onHot);
  useEffect(() => {
    hotRef.current = onHot;
  }, [onHot]);

  useEffect(() => {
    latest.current = index;
    world.current?.goTo(index);
  }, [index]);

  useEffect(() => {
    const el = box.current;
    const cv = canvas.current;
    const layer = tagLayer.current;
    if (!el || !cv || !layer) return;

    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    const osDark = window.matchMedia('(prefers-color-scheme: dark)');
    const overlay = window.matchMedia(OVERLAY);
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
          start: latest.current,
          reduce: calm.matches,
          dark: isDark(),
          overlay: () => overlay.matches,
          onHot: (part) => hotRef.current(part),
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
        // The visitor may have moved on while the chunk loaded.
        w.goTo(latest.current);
      } catch {
        // No WebGL, or the chunk failed to load: the illustration stays.
        w = null;
        world.current = null;
      }
    };

    // After first paint and out of the way of hydration.
    // Safari has no requestIdleCallback.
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
    overlay.addEventListener('change', syncSize);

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
      overlay.removeEventListener('change', syncSize);
      w?.dispose();
      world.current = null;
    };
  }, []);

  /* ---------------- pointer: tap an island, or swipe ---------------- */

  const press = useRef<{ x: number; y: number; t: number; id: number } | null>(null);

  const pickAt = (e: PointerEvent<HTMLDivElement>) => {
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
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (Math.abs(dx) >= SWIPE_PX && Math.abs(dx) > Math.abs(dy) * 1.5) {
      onStep(dx < 0 ? 1 : -1);
      return;
    }
    if (Math.hypot(dx, dy) < TAP_PX && e.timeStamp - p.t < TAP_MS) {
      const stop = pickAt(e);
      if (stop >= 0) onPick(stop);
    }
  };

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    const stop = pickAt(e);
    e.currentTarget.style.cursor = stop >= 0 && stop !== latest.current ? 'pointer' : '';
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
