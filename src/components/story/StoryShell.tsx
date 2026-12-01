'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type MouseEvent,
} from 'react';
import { RoomLegal } from '@/components/rooms/RoomLegal';
import { plainClick } from '@/components/rooms/RoomNext';
import { BrandLogo } from '@/components/shell/BrandLogo';
import { ThemeToggle } from '@/components/shell/ThemeToggle';
import { Accent } from '@/components/ui/Accent';
import { StoryMap } from './StoryMap';
import { StoryStage, type StageHandle } from './StoryStage';
import {
  STOPS,
  STORY,
  STORY_PAGES,
  clampStop,
  spotId,
  stopAt,
  stopId,
  type StoryLink,
  type StorySpot,
} from './story';
import type { Inset, SpotElement } from './world/createWorld';

/** Without JavaScript the map and the theme switch do nothing, so they go. */
const NO_SCRIPT_CSS = `.story-map-btn,.story-theme{display:none!important}`;

/**
 * How far along the walk the figure should be, for how far a stop has been
 * scrolled (both 0..1). It sets off almost at once and should arrive three
 * quarters of the way through; the walk itself sets its own pace.
 */
const SET_OFF = 0.05;
const ARRIVE = 0.75;
function travel(scrolled: number): number {
  const t = Math.max(0, Math.min(1, (scrolled - SET_OFF) / (ARRIVE - SET_OFF)));
  return t * t * (3 - 2 * t);
}

/** How long the screen takes to fade out after a walk in, before the page changes. */
const FADE_MS = 220;
/** How long the pointer may be between an object and its bubble before the bubble shuts. */
const HOVER_GRACE_MS = 340;

const isPage = (href: string) => href.startsWith('/');

/** Where pressing an object takes the visitor, if anywhere. */
const destOf = (spot: StorySpot): StoryLink | undefined =>
  spot.direct ?? spot.links?.find((l) => l.enter && isPage(l.href));

/** Too small to pin a stop to one screen. Matches the stylesheet. */
const TINY = '(max-height: 420px) and (max-width: 559px)';

/** The least height, in CSS pixels, a stop must leave its island once pinned. */
const ROOM = 120;

/**
 * The object the visitor last walked into, kept for the session so that
 * coming Back plays the walk out of it.
 */
const EXIT_KEY = 'adt-story-exit';

/** When the browser last went back or forward. Outlives this page's unmount. */
let wentBackAt = 0;
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    wentBackAt = Date.now();
  });
}

/** The object to walk back out of, if the visitor has just come Back from it. */
function takeExit(): { stop: number; id: string } | null {
  try {
    const raw = window.sessionStorage.getItem(EXIT_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(EXIT_KEY);
    const saved = JSON.parse(raw) as { stop?: unknown; id?: unknown; at?: unknown };
    if (typeof saved.stop !== 'number' || typeof saved.id !== 'string' || typeof saved.at !== 'number') return null;
    // Back within this visit, or a page just restored by Back; not a fresh
    // arrival on the homepage by a link.
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    const cameBack = Date.now() - wentBackAt < 3000 || (nav?.type === 'back_forward' && performance.now() < 8000);
    if (!cameBack || Date.now() - saved.at > 30 * 60 * 1000) return null;
    if (!STORY[saved.stop]?.spots.some((s) => s.id === saved.id)) return null;
    return { stop: saved.stop, id: saved.id };
  } catch {
    return null;
  }
}

type PressBy = 'mouse' | 'touch' | 'key';

/**
 * Story mode: the homepage as a walk along a chain of islands.
 *
 * The scene fills the screen under the top bar. Each stop's heading floats
 * over the sky, and the rest of its story is on the island: the objects
 * themselves can be hovered and pressed, and each has a label pinned to it.
 * Hovering an object or its label shows its sentence; pressing one that leads
 * somewhere walks the figure in, the camera follows, and the page behind it
 * opens. Coming Back walks the figure out again.
 *
 * The page itself does not move. Once ready, this component is a fixed,
 * full-screen box that scrolls inside itself: seven screens of scroll, one per
 * stop, with the scene and the stops pinned in it. So on a phone a swipe walks
 * the figure and nothing else slides, and the browser's bars stay put.
 *
 * Every stop is in the served HTML, in order, as headings, text and links.
 * Until the page has hydrated, without JavaScript, and in a window too small
 * to pin a stop, they are a plain long page over the pinned illustration.
 *
 * Safeguards (CLAUDE.md rule 3, story-mode exception) — do not remove them:
 * - The scroll is the browser's own, on an ordinary scrolling box. Nothing
 *   listens for the wheel or a touch, prevents one, or snaps: it only reads
 *   how far the box has scrolled.
 * - Nothing plays on a timer. The figure moves when the visitor scrolls, or
 *   chooses an object, or comes Back from one.
 * - Stops other than the current one are clipped from view, not removed: a
 *   screen reader reads every stop, and focus landing in one brings it into
 *   place.
 * - One bubble at a time, shown by hover, by keyboard focus or by a tap, and
 *   put away by leaving, by Escape or by a tap elsewhere. Shut, it is clipped
 *   and not hidden, so its sentence is still read after its label.
 * - Every object that leads somewhere has a real link on its label. A walk in
 *   or out is skipped under reduced motion.
 */
export function StoryShell() {
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const [ready, setReady] = useState(false);
  /** Which label's bubble each way of pointing asks for, as `stop:id`. */
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [tapped, setTapped] = useState<string | null>(null);
  /** A label whose bubble Escape has put away, until the pointer or focus leaves it. */
  const [dismissed, setDismissed] = useState<string | null>(null);
  /** A walk in or out is under way: the labels step aside for it. */
  const [busy, setBusy] = useState(false);
  const [fading, setFading] = useState(false);
  /** What a screen reader is told about a walk in or out. */
  const [status, setStatus] = useState('');
  /** Every stop's heading fits its screen with room left for the island. */
  const [roomy, setRoomy] = useState(true);
  const [tiny, setTiny] = useState(false);

  const root = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLElement>(null);
  const stage = useRef<StageHandle>(null);
  const scenes = useRef<HTMLOListElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const meter = useRef<HTMLSpanElement>(null);
  /** The scroll position at which each stop is exactly in place. */
  const homes = useRef<number[]>([]);
  /** The stop the page is nearest, for code that runs outside a render. */
  const nearest = useRef(0);
  /** The next scroll is a jump: the figure is placed, not walked. */
  const cutNext = useRef(false);
  /** A link to a stop is moving focus to its heading: not a stop to bring in. */
  const landing = useRef(false);
  /** The last press was a finger, not a mouse. */
  const byTouch = useRef(false);
  const busyNow = useRef(false);
  const returned = useRef(false);
  const hoverTimer = useRef(0);
  const giveBackTimer = useRef(0);

  const last = STOPS - 1;

  /** The one bubble on show: a hover wins over focus, and focus over a tap. */
  const shown = [hovered, focused, tapped].find((k) => k !== null && k !== dismissed) ?? null;

  // The overlay switches from a plain page to pinned scenes once script runs,
  // unless the window is too small to hold a stop on one screen: at 400% zoom,
  // or wherever a heading turns out too tall for it. Then it stays a plain
  // page, which reflows like any other. A resize tries the pinned layout again.
  useEffect(() => {
    const small = window.matchMedia(TINY);
    const sync = () => setTiny(small.matches);
    let seen = { w: window.innerWidth, h: window.innerHeight };
    const retry = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (w === seen.w && h < seen.h + 120) return;
      seen = { w, h };
      setRoomy(true);
    };
    sync();
    small.addEventListener('change', sync);
    window.addEventListener('resize', retry);
    return () => {
      small.removeEventListener('change', sync);
      window.removeEventListener('resize', retry);
    };
  }, []);
  useEffect(() => setReady(!tiny && roomy), [tiny, roomy]);

  const onNear = useCallback((stop: number) => {
    nearest.current = stop;
    setIndex((was) => (was === stop ? was : stop));
  }, []);

  // A bubble belongs to the stop it was shown on.
  useEffect(() => {
    setHovered(null);
    setTapped(null);
    setDismissed(null);
  }, [index]);

  // The object whose bubble is showing gets the ring.
  useEffect(() => {
    if (!shown) {
      stage.current?.setHot(nearest.current, null);
      return;
    }
    const cut = shown.indexOf(':');
    stage.current?.setHot(Number(shown.slice(0, cut)), shown.slice(cut + 1));
  }, [shown]);

  // Read the scroll, tell the scene. One measurement of where the stops are,
  // then one cheap sum per frame while the box scrolls.
  useEffect(() => {
    if (!ready) return;
    const scroller = root.current;
    const list = scenes.current;
    const spacers = track.current;
    if (!scroller || !list || !spacers) return;
    const handle = stage.current;
    const sceneEls = Array.from(list.children).filter((el): el is HTMLElement => el instanceof HTMLElement);
    const spacerEls = Array.from(spacers.children).filter((el): el is HTMLElement => el instanceof HTMLElement);
    let frame = 0;

    const read = () => {
      frame = 0;
      const at0 = homes.current;
      if (at0.length < 2) return;
      const y = scroller.scrollTop;
      let k = 0;
      while (k < at0.length - 2 && y >= (at0[k + 1] ?? Infinity)) k++;
      const from = at0[k] ?? 0;
      const to = at0[k + 1] ?? from + 1;
      const scrolled = Math.max(0, Math.min(1, (y - from) / Math.max(1, to - from)));
      const at = k + travel(scrolled);
      const cut = cutNext.current;
      cutNext.current = false;
      stage.current?.setProgress(at, cut);
      if (meter.current) meter.current.style.transform = `scaleX(${(at / last).toFixed(4)})`;
    };

    const measure = () => {
      // One screen is exactly this box's height, whatever the browser's bars
      // are doing: every pinned thing is sized from it.
      scroller.style.setProperty('--story-vh', `${scroller.clientHeight}px`);
      // A stop is in place when its screen of scroll starts just under the
      // bar, and the stylesheet says how far down that is.
      const pin = parseFloat(getComputedStyle(list).top) || 0;
      const top = scroller.getBoundingClientRect().top - scroller.scrollTop;
      homes.current = spacerEls.map((el) => el.getBoundingClientRect().top - top - pin);
      // What each stop's heading, and the start's cue, cover.
      let cramped = false;
      const insets: Inset[] = sceneEls.map((el) => {
        const hud = el.querySelector<HTMLElement>('.story-hud');
        const cue = el.querySelector<HTMLElement>('.story-cue');
        if (!hud) return { top: 0, bottom: 0, left: 0 };
        // On a short, wide screen the heading is a column down the left, and
        // the island has the rest of the width; otherwise it is a band across
        // the top, and the island has what is under it.
        if (hud.offsetWidth < el.clientWidth * 0.7) {
          // A column whose text runs past its foot cannot be pinned either.
          if (hud.scrollHeight > hud.clientHeight + 1) cramped = true;
          return { top: 0, bottom: 0, left: hud.offsetLeft + hud.offsetWidth };
        }
        return {
          top: hud.offsetTop + hud.offsetHeight,
          bottom: cue ? el.offsetHeight - cue.offsetTop + 8 : 0,
          left: 0,
        };
      });
      // A heading that leaves the island less than this cannot be pinned:
      // something would be cut off with no way to scroll to it.
      const screen = sceneEls[0]?.offsetHeight ?? 0;
      if (cramped || insets.some((i) => screen - i.top - i.bottom < ROOM)) {
        setRoomy(false);
        return;
      }
      stage.current?.setInsets(insets);
      const spots: SpotElement[] = Array.from(list.querySelectorAll<HTMLElement>('[data-spot]')).map((el) => ({
        stop: Number(el.dataset.stop),
        id: el.dataset.spot ?? '',
        el,
      }));
      stage.current?.setSpots(spots);
      read();
    };

    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };

    measure();

    if (!returned.current) {
      returned.current = true;
      // Back from a page the figure walked into: start on that island and
      // walk back out of the object.
      const exit = takeExit();
      // Otherwise, a link to a stop from another page, or a reload on one.
      const hashed = STORY.findIndex((s) => `#${stopId(s)}` === window.location.hash);
      const startAt = exit ? exit.stop : hashed;
      if (startAt > 0) {
        cutNext.current = true;
        scroller.scrollTo({ top: homes.current[startAt] ?? 0, behavior: 'auto' });
        read();
      }
      if (exit && stage.current) {
        busyNow.current = true;
        setBusy(true);
        void stage.current.leave(exit.stop, exit.id).then(() => {
          busyNow.current = false;
          setBusy(false);
          // Say where the visitor is, and put focus there, so the next Tab
          // carries on from this stop.
          setStatus(`Back at ${stopAt(exit.stop).title}`);
          const heading = list.children[exit.stop]?.querySelector<HTMLElement>('.story-title');
          landing.current = true;
          heading?.focus({ preventScroll: true });
          landing.current = false;
        });
      }
    }

    // Headings and labels change size as the web fonts land, or with a
    // visitor's own text settings.
    const sizes = new ResizeObserver(measure);
    sizes.observe(scroller);
    sizes.observe(list);
    for (const hud of list.querySelectorAll('.story-hud')) sizes.observe(hud);
    void document.fonts?.ready.then(measure);
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      scroller.removeEventListener('scroll', onScroll);
      scroller.style.removeProperty('--story-vh');
      // Back to a plain page: the labels go back into its flow.
      handle?.setSpots([]);
    };
  }, [ready, last]);

  // A tap anywhere but a label or the scene closes a tapped bubble. Escape
  // puts away whichever bubble is showing.
  useEffect(() => {
    if (!ready) return;
    const onDown = (e: PointerEvent) => {
      byTouch.current = e.pointerType !== 'mouse';
      if (!(e.target instanceof Element) || !e.target.closest('.story-spot, .story-stage')) setTapped(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !shown) return;
      // A link inside the bubble is about to be hidden: hand focus back to
      // its label first, so the keyboard keeps its place.
      const active = document.activeElement;
      const bubble = active instanceof HTMLElement ? active.closest('.story-bubble') : null;
      bubble?.parentElement?.querySelector<HTMLElement>(':scope > a, :scope > button')?.focus();
      setDismissed(shown);
      setTapped(null);
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [ready, shown]);

  // The document cannot scroll, so the keys that would scroll it are passed to
  // the box that does: Space, Page Up and Down, Home, End and the up and down
  // arrows. Only when nothing that uses those keys has focus. This is the
  // keyboard's own scrolling, sent to the right box; the wheel and touch
  // need no help and get none.
  useEffect(() => {
    if (!ready) return;
    const onKey = (e: KeyboardEvent) => {
      const scroller = root.current;
      if (!scroller || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const t = e.target instanceof HTMLElement ? e.target : null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;
      // Space belongs to a focused button or link.
      if (e.key === ' ' && t?.closest('a, button')) return;
      const page = scroller.clientHeight * 0.9;
      const by: Record<string, number> = {
        ' ': e.shiftKey ? -page : page,
        PageDown: page,
        PageUp: -page,
        ArrowDown: 60,
        ArrowUp: -60,
      };
      if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        scroller.scrollTo({ top: e.key === 'Home' ? 0 : scroller.scrollHeight });
        return;
      }
      const delta = by[e.key];
      if (delta === undefined) return;
      e.preventDefault();
      scroller.scrollBy({ top: delta });
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [ready]);

  /**
   * Scrolls a stop into place. The figure walks there because the box
   * scrolled; a jump of more than two stops, or one made from the keyboard,
   * is a cut.
   */
  const scrollToStop = useCallback((stop: number, instant = false) => {
    const home = homes.current[stop];
    if (home === undefined) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const jump = instant || calm || Math.abs(stop - nearest.current) > 2;
    if (jump) cutNext.current = true;
    root.current?.scrollTo({ top: home, behavior: jump ? 'auto' : 'smooth' });
  }, []);

  /**
   * Goes to a stop from a link: the trail, the map, "Start the journey".
   * Focus goes with it, to the stop's heading, so the next Tab carries on
   * from there and a screen reader says where it has landed.
   */
  const goStop = useCallback(
    (stop: number, fromKeyboard = false) => {
      const at = clampStop(stop);
      scrollToStop(at, fromKeyboard);
      const heading = scenes.current?.children[at]?.querySelector<HTMLElement>('.story-title');
      landing.current = true;
      heading?.focus({ preventScroll: true });
      landing.current = false;
    },
    [scrollToStop],
  );

  /** A stop link: a real anchor; a plain click scrolls there. */
  const toStop = (stop: number) => (e: MouseEvent) => {
    if (!plainClick(e)) return;
    e.preventDefault();
    // A click from Enter on a focused link reports no pointer position.
    goStop(stop, e.detail === 0);
  };

  /**
   * Focus landing in a stop other than the one on show, by Tab or by a
   * screen reader's cursor: bring that stop into place at once, so the focus
   * is never on something out of sight. A press with a pointer is ignored:
   * the visitor is already looking at what they pressed.
   */
  const byPointer = useRef(false);
  const onPointerDown = () => {
    byPointer.current = true;
    window.setTimeout(() => {
      byPointer.current = false;
    }, 0);
  };
  const onFocus = (e: FocusEvent<HTMLOListElement>) => {
    if (byPointer.current || landing.current || !ready || busy) return;
    // Controls, and headings reached by a screen reader.
    if (!e.target.closest('a, button, .story-title')) return;
    const scene = e.target.closest('.story-scene');
    const at = scene ? Array.prototype.indexOf.call(e.currentTarget.children, scene) : -1;
    if (at >= 0 && at !== nearest.current) scrollToStop(at, true);
  };

  /* ---------------- the objects, their labels and bubbles ---------------- */

  /** The pointer is on an object or its label, or (null) has left it. */
  const hover = useCallback((key: string | null) => {
    window.clearTimeout(hoverTimer.current);
    if (key !== null) {
      setHovered(key);
      return;
    }
    // A moment's grace, so the pointer can cross from an object to its bubble.
    hoverTimer.current = window.setTimeout(() => {
      setHovered(null);
      setDismissed(null);
    }, HOVER_GRACE_MS);
  }, []);
  useEffect(
    () => () => {
      window.clearTimeout(hoverTimer.current);
      window.clearTimeout(giveBackTimer.current);
    },
    [],
  );

  /**
   * The figure walks into an object and its page opens. Coming Back should
   * land on this island and walk back out, so where it went in is kept.
   */
  const walkIn = useCallback(
    async (stop: number, id: string, link: StoryLink) => {
      if (busyNow.current) return;
      window.history.replaceState(window.history.state, '', `#${stopId(stopAt(stop))}`);
      try {
        window.sessionStorage.setItem(EXIT_KEY, JSON.stringify({ stop, id, at: Date.now() }));
      } catch {
        // Storage blocked: Back still returns to this island, without the walk out.
      }
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        router.push(link.href);
        return;
      }
      busyNow.current = true;
      window.clearTimeout(hoverTimer.current);
      setHovered(null);
      setTapped(null);
      // The labels step aside for the walk, so focus moves to the page itself,
      // and the status line says what is happening.
      const pressed = document.activeElement;
      main.current?.focus({ preventScroll: true });
      setBusy(true);
      setStatus(`Opening ${link.label}`);
      router.prefetch(link.href);
      // If the next page does not arrive, give this one back, focus and all.
      giveBackTimer.current = window.setTimeout(() => {
        busyNow.current = false;
        setBusy(false);
        setFading(false);
        setStatus('');
        stage.current?.restore();
        if (pressed instanceof HTMLElement) pressed.focus({ preventScroll: true });
      }, 4000);
      await stage.current?.enter(stop, id);
      setFading(true);
      await new Promise((r) => window.setTimeout(r, FADE_MS));
      router.push(link.href);
    },
    [router],
  );

  /**
   * An object, or its label, was pressed.
   *
   * - One that leads somewhere: walk in. With a mouse the hover has already
   *   shown its sentence. A finger on the object itself has no hover, so its
   *   first tap shows the sentence and its second walks in; a door has no
   *   sentence to read first and opens at once. A press on the label goes at
   *   once however it is made: it is a link, and its text says where to.
   * - One that leads nowhere (Air, Droi, Tech): a tap shows its sentence, and
   *   another puts it away; Enter shows it. A mouse click does nothing,
   *   because the hover is already showing it.
   */
  const press = (stop: number, id: string, by: PressBy, onLabel: boolean, e?: MouseEvent) => {
    const spot = stopAt(stop).spots.find((s) => s.id === id);
    if (!spot || busyNow.current) return;
    const key = `${stop}:${id}`;
    const dest = destOf(spot);
    if (!dest) {
      e?.preventDefault();
      if (by === 'mouse') return;
      if (by === 'touch' && shown === key) {
        setTapped(null);
        return;
      }
      setDismissed(null);
      if (by === 'touch') setTapped(key);
      else setFocused(key);
      return;
    }
    if (e && !plainClick(e)) return;
    e?.preventDefault();
    if (by === 'touch' && !onLabel && !spot.direct && shown !== key) {
      setDismissed(null);
      setTapped(key);
      return;
    }
    void walkIn(stop, id, dest);
  };

  /** How a click on a label was made. */
  const pressedBy = (e: MouseEvent): PressBy => (e.detail === 0 ? 'key' : byTouch.current ? 'touch' : 'mouse');

  return (
    <div
      ref={root}
      data-tone="home"
      className="story"
      data-ready={ready ? '' : undefined}
      data-entering={busy ? '' : undefined}
      data-fading={fading ? '' : undefined}
    >
      <noscript>
        <style dangerouslySetInnerHTML={{ __html: NO_SCRIPT_CSS }} />
      </noscript>

      <header className="story-bar">
        <Link href="/" aria-label="AirdroiTech home" className="flex min-h-tap flex-none items-center">
          <BrandLogo height="24px" />
        </Link>

        {/* The trail: the journey as the page's navigation. Desktop only; on
            phones the same list is in the map. */}
        <nav aria-label="Story stops" className="story-trail">
          {/* role="list": Safari drops the list role when list-style is none. */}
          <ol role="list">
            {STORY.map((s, i) => (
              <li key={s.key}>
                {/* "Name" or "Work" alone says little in a list of links, so
                    the name carries the stop's title after the visible word. */}
                <a
                  href={`#${stopId(s)}`}
                  aria-label={`${s.short}: ${s.title}`}
                  aria-current={i === index ? 'step' : undefined}
                  data-done={i < index ? '' : undefined}
                  onClick={toStop(i)}
                >
                  <span className="story-trail-dot" aria-hidden="true" />
                  {s.short}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="flex flex-none items-center">
          <StoryMap index={index} onGo={goStop} />
          <ThemeToggle className="story-theme text-chrome-body hover:text-chrome-link" />
        </div>

        {/* How far along the journey the page is. Decorative: the trail and
            each stop's own heading say the same in words. */}
        <span className="story-meter" aria-hidden="true">
          <span ref={meter} />
        </span>
      </header>

      {/* Focusable from script only: focus rests here during a walk in. */}
      <main ref={main} id="main" className="story-main" tabIndex={-1}>
        <StoryStage
          ref={stage}
          index={index}
          onNear={onNear}
          onPick={(i) => goStop(i)}
          onSpotHover={(stop, id) => hover(id === null ? null : `${stop}:${id}`)}
          onSpotPress={(stop, id, touch) => press(stop, id, touch ? 'touch' : 'mouse', false)}
          onBlank={() => setTapped(null)}
        />

        <ol ref={scenes} role="list" className="story-scenes" onFocus={onFocus} onPointerDown={onPointerDown}>
          {STORY.map((s, i) => {
            const Heading = i === 0 ? 'h1' : 'h2';
            return (
              <li
                key={s.key}
                // The stop's anchor, while the page is a plain one. Once it is
                // pinned, the anchor moves to the stop's stretch of scroll.
                id={ready ? undefined : stopId(s)}
                className="story-scene"
                data-current={i === index ? '' : undefined}
              >
                <div className="story-hud">
                  <p className="story-eyebrow">{s.eyebrow}</p>
                  {/* Focusable from script only: a link to this stop lands here. */}
                  <Heading className="story-title" tabIndex={-1}>
                    <Accent text={s.title} accent={s.accent} tone="chrome" />
                  </Heading>
                  {s.lede ? <p className="story-lede">{s.lede}</p> : null}
                  {s.hint ? <p className="story-hint">{s.hint}</p> : null}
                </div>

                {s.spots.length > 0 ? (
                  <ul role="list" className="story-spots">
                    {s.spots.map((sp, n) => {
                      const key = `${i}:${sp.id}`;
                      const bubble = spotId(s, sp);
                      const dest = destOf(sp);
                      const isShown = shown === key;
                      return (
                        <li
                          key={sp.id}
                          className="story-spot"
                          data-stop={i}
                          data-spot={sp.id}
                          data-open={isShown ? '' : undefined}
                          // Its place in the stack the labels sit in until the
                          // scene pins them to their objects.
                          style={{ '--n': n } as CSSProperties}
                          onPointerEnter={(e) => {
                            if (e.pointerType === 'mouse') hover(key);
                          }}
                          onPointerLeave={(e) => {
                            if (e.pointerType === 'mouse') hover(null);
                          }}
                          onFocus={(e) => {
                            // The keyboard's focus shows a bubble; the focus a
                            // mouse press leaves behind does not.
                            if (e.target.matches(':focus-visible')) setFocused(key);
                          }}
                          onBlur={(e) => {
                            if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                            setFocused(null);
                            if (dismissed === key) setDismissed(null);
                          }}
                        >
                          {dest ? (
                            // Leads somewhere: a real link, so it opens in a new
                            // tab on a modified click and works without script.
                            <a
                              href={dest.href}
                              className={sp.direct ? 'story-chip story-chip-go' : 'story-chip'}
                              onClick={ready ? (e) => press(i, sp.id, pressedBy(e), true, e) : undefined}
                            >
                              {sp.direct ? null : <span aria-hidden="true" className="story-chip-dot" />}
                              {sp.label}
                              {sp.direct ? (
                                <span aria-hidden="true" className="story-chip-icon">
                                  →
                                </span>
                              ) : (
                                <span className="sr-only">: {dest.label}</span>
                              )}
                            </a>
                          ) : ready ? (
                            // Its sentence follows it in the page, so it needs
                            // no expanded state: there is nothing more to open.
                            <button
                              type="button"
                              className="story-chip"
                              data-on={isShown ? '' : undefined}
                              onClick={(e) => press(i, sp.id, pressedBy(e), true, e)}
                            >
                              <span aria-hidden="true" className="story-chip-dot" />
                              {sp.label}
                            </button>
                          ) : (
                            // A plain page has nothing to open: a label.
                            <span className="story-chip">{sp.label}</span>
                          )}

                          <div id={bubble} className="story-bubble">
                            {sp.detail ? <p className="story-bubble-text">{sp.detail}</p> : null}
                            {sp.links && sp.links.length > 0 ? (
                              <ul role="list" className="story-bubble-links">
                                {sp.links.map((link) => (
                                  <li key={link.href}>
                                    {isPage(link.href) ? (
                                      <Link
                                        href={link.href}
                                        onClick={(e) => {
                                          if (!ready || !link.enter || !plainClick(e)) return;
                                          e.preventDefault();
                                          void walkIn(i, sp.id, link);
                                        }}
                                      >
                                        {link.label} <span aria-hidden="true">→</span>
                                      </Link>
                                    ) : (
                                      <a href={link.href}>{link.label}</a>
                                    )}
                                  </li>
                                ))}
                              </ul>
                            ) : null}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}

                {i === 0 ? (
                  <div className="story-cue">
                    <a href={`#${stopId(stopAt(1))}`} className="story-go" onClick={toStop(1)}>
                      Start the journey <span aria-hidden="true">↓</span>
                    </a>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>

        <p role="status" className="sr-only">
          {status}
        </p>

        {/* Seven screens of scroll: the length of the walk. Each stretch
            carries its stop's anchor, so a link to #stop-… from anywhere, the
            browser's own or the router's, scrolls to the right place. */}
        <div ref={track} className="story-track" aria-hidden="true">
          {STORY.map((s) => (
            <span key={s.key} id={ready ? stopId(s) : undefined} />
          ))}
        </div>

        {/* Without JavaScript there is no map, so the pages are listed here. */}
        <noscript>
          <nav aria-label="Pages" className="story-pages">
            <ul role="list" className="story-bubble-links">
              {STORY_PAGES.map((p) => (
                <li key={p.href}>
                  <a href={p.href}>{p.label}</a>
                </li>
              ))}
            </ul>
          </nav>
        </noscript>
      </main>

      <footer className="story-foot">
        <RoomLegal />
      </footer>

      {/* Covers the screen for the moment between a walk in and the next page. */}
      <div className="story-fade" aria-hidden="true" />
    </div>
  );
}
