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
import { STOPS, STORY, STORY_PAGES, clampStop, spotId, stopAt, stopId, type StoryLink } from './story';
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

const isPage = (href: string) => href.startsWith('/');

/** Too small to pin a stop to one screen. Matches the stylesheet. */
const TINY = '(max-height: 420px) and (max-width: 559px)';

/** The least height, in CSS pixels, a stop must leave its island once pinned. */
const ROOM = 160;

/**
 * Story mode: the homepage as a walk along a chain of islands.
 *
 * There is no caption card. The scene fills the screen under the top bar.
 * Each stop's heading floats over the sky, and the rest of its story is on
 * the island: labels pinned to the objects, which open a bubble with a
 * sentence and a link. Some objects are doors: choose one and the figure
 * walks in, the camera follows, and the page behind it opens.
 *
 * Scrolling the page is what moves the figure, as before: seven screens of
 * scroll, one per stop, with the scene and the stops' overlay pinned.
 *
 * Every stop is in the served HTML, in order, as headings, text and links.
 * Until the page has hydrated, and without JavaScript, they are laid out as a
 * plain long page over the pinned illustration; the first screen is the same
 * either way, so nothing on it shifts when the scene takes over.
 *
 * Safeguards (CLAUDE.md rule 3, story-mode exception) — do not remove them:
 * - The scroll is the browser's own. Nothing listens for the wheel or a
 *   touch, prevents one, or snaps the page: it only reads `scrollY`.
 * - Nothing plays on a timer. The figure moves when the page scrolls, or
 *   when the visitor chooses a door.
 * - Stops other than the current one are clipped from view, not removed: a
 *   screen reader reads every stop, and a keyboard that tabs into one brings
 *   it into place.
 * - A bubble opens on hover, on focus, or on a tap, and its sentence is the
 *   label's description, so it is read with the label.
 * - A walk in is skipped under reduced motion, and every door is a real link.
 */
export function StoryShell() {
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const [ready, setReady] = useState(false);
  /** The spot whose bubble a tap has opened, as `stop:id`. */
  const [open, setOpen] = useState<string | null>(null);
  /** A label whose hover or focus bubble Escape has put away, as `stop:id`. */
  const [dismissed, setDismissed] = useState<string | null>(null);
  /** A walk in is under way (its link's name), and then the screen fading out. */
  const [entering, setEntering] = useState<string | null>(null);
  const [fading, setFading] = useState(false);
  /** Every stop's heading fits its screen with room left for the island. */
  const [roomy, setRoomy] = useState(true);
  const [tiny, setTiny] = useState(false);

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
  const main = useRef<HTMLElement>(null);

  const last = STOPS - 1;

  // The overlay switches from a plain page to pinned scenes once script runs,
  // unless the window is too small to hold a stop on one screen: at 400% zoom,
  // or wherever a heading turns out too tall for it (large text, a short
  // window). Then it stays a plain page, which reflows like any other. A
  // resize tries the pinned layout again.
  useEffect(() => {
    const small = window.matchMedia(TINY);
    const sync = () => setTiny(small.matches);
    // Only a window that is wider, narrower or clearly taller is worth a new
    // try: a phone's address bar sliding away on scroll is not.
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

  // A bubble belongs to the stop it was opened on.
  useEffect(() => setOpen(null), [index]);

  // Read the scroll, tell the scene. One measurement of where the stops are,
  // then one cheap sum per frame while the page moves.
  useEffect(() => {
    if (!ready) return;
    const list = scenes.current;
    const spacers = track.current;
    if (!list || !spacers) return;
    const handle = stage.current;
    const sceneEls = Array.from(list.children).filter((el): el is HTMLElement => el instanceof HTMLElement);
    const spacerEls = Array.from(spacers.children).filter((el): el is HTMLElement => el instanceof HTMLElement);
    let frame = 0;

    const read = () => {
      frame = 0;
      const at0 = homes.current;
      if (at0.length < 2) return;
      const y = window.scrollY;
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
      // A stop is in place when its screen of scroll starts just under the
      // bar, and the stylesheet says how far down that is.
      const pin = parseFloat(getComputedStyle(list).top) || 0;
      homes.current = spacerEls.map((el) => el.getBoundingClientRect().top + window.scrollY - pin);
      // What each stop's heading, and the start's cue, cover.
      const insets: Inset[] = sceneEls.map((el) => {
        const hud = el.querySelector<HTMLElement>('.story-hud');
        const cue = el.querySelector<HTMLElement>('.story-cue');
        return {
          top: hud ? hud.offsetTop + hud.offsetHeight : 0,
          bottom: cue ? el.offsetHeight - cue.offsetTop + 8 : 0,
          left: 0,
        };
      });
      // A heading that leaves the island less than this cannot be pinned:
      // something would be cut off with no way to scroll to it.
      const screen = sceneEls[0]?.offsetHeight ?? 0;
      if (insets.some((i) => screen - i.top - i.bottom < ROOM)) {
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
    // A link to a stop from another page, or a reload on one.
    const hashed = STORY.findIndex((s) => `#${stopId(s)}` === window.location.hash);
    if (hashed > 0) {
      cutNext.current = true;
      window.scrollTo({ top: homes.current[hashed] ?? 0, behavior: 'auto' });
    }
    // Headings and labels change size as the web fonts land, or with a
    // visitor's own text settings.
    const sizes = new ResizeObserver(measure);
    sizes.observe(list);
    for (const hud of list.querySelectorAll('.story-hud')) sizes.observe(hud);
    void document.fonts?.ready.then(measure);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', measure);
      // Back to a plain page: the labels go back into its flow.
      handle?.setSpots([]);
    };
  }, [ready, last]);

  // A tap anywhere but a label closes its bubble. Escape closes an open
  // bubble, or puts away one showing under the pointer or focus.
  useEffect(() => {
    if (!ready) return;
    const onDown = (e: PointerEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest('.story-spot')) setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (open) {
        setOpen(null);
        return;
      }
      const shown = document.querySelector<HTMLElement>('.story-spot:hover, .story-spot:focus-within');
      if (shown) setDismissed(`${shown.dataset.stop}:${shown.dataset.spot}`);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [ready, open]);

  /**
   * Scrolls a stop into place. The figure walks there because the page moved;
   * a jump of more than two stops, or one made from the keyboard, is a cut.
   */
  const scrollToStop = useCallback((stop: number, instant = false) => {
    const home = homes.current[stop];
    if (home === undefined) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const jump = instant || calm || Math.abs(stop - nearest.current) > 2;
    if (jump) cutNext.current = true;
    window.scrollTo({ top: home, behavior: jump ? 'auto' : 'smooth' });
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
    if (byPointer.current || landing.current || !ready || entering) return;
    // Controls, and headings reached by a screen reader.
    if (!e.target.closest('a, button, .story-title')) return;
    const scene = e.target.closest('.story-scene');
    const at = scene ? Array.prototype.indexOf.call(e.currentTarget.children, scene) : -1;
    if (at >= 0 && at !== nearest.current) scrollToStop(at, true);
  };

  /* ---------------- the labels ---------------- */

  /** Rings the object under the pointer or focus, or the open bubble's. */
  const point = (stop: number, id: string | null) => {
    const keep = id ?? (open?.startsWith(`${stop}:`) ? open.slice(String(stop).length + 1) : null);
    stage.current?.setHot(stop, keep);
  };

  /**
   * Follows a link from a label. A link to a page of this site, chosen with a
   * plain click or Enter, is a walk in: the figure crosses to the object and
   * goes in, the screen fades, and the page opens. Anything else (a new tab,
   * an email link) is left to the browser.
   */
  const follow = (stop: number, id: string, link: StoryLink) => async (e: MouseEvent) => {
    if (!link.enter || !isPage(link.href) || !plainClick(e)) return;
    e.preventDefault();
    if (entering) return;
    // Coming back should land on this island, not wherever the browser's own
    // scroll restoration puts a page whose height changes as it hydrates.
    window.history.replaceState(window.history.state, '', `#${stopId(stopAt(stop))}`);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      router.push(link.href);
      return;
    }
    setOpen(null);
    // The labels step aside for the walk, so focus moves to the page itself,
    // and the status line says what is happening.
    main.current?.focus({ preventScroll: true });
    setEntering(link.label);
    router.prefetch(link.href);
    // If the next page does not arrive, give this one back.
    window.setTimeout(() => {
      setEntering(null);
      setFading(false);
    }, 4000);
    await stage.current?.enter(stop, id);
    setFading(true);
    await new Promise((r) => window.setTimeout(r, FADE_MS));
    router.push(link.href);
  };

  return (
    <div
      data-tone="home"
      className="story"
      data-ready={ready ? '' : undefined}
      data-entering={entering !== null ? '' : undefined}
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
        <StoryStage ref={stage} index={index} onNear={onNear} onPick={(i) => goStop(i)} />

        <ol ref={scenes} role="list" className="story-scenes" onFocus={onFocus} onPointerDown={onPointerDown}>
          {STORY.map((s, i) => {
            const Heading = i === 0 ? 'h1' : 'h2';
            return (
              <li key={s.key} id={stopId(s)} className="story-scene" data-current={i === index ? '' : undefined}>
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
                      const detailId = sp.detail && sp.direct ? `${bubble}-detail` : undefined;
                      const isOpen = open === key;
                      return (
                        <li
                          key={sp.id}
                          className="story-spot"
                          data-stop={i}
                          data-spot={sp.id}
                          data-open={isOpen ? '' : undefined}
                          data-dismissed={dismissed === key ? '' : undefined}
                          // Its place in the stack the labels sit in until the
                          // scene pins them to their objects.
                          style={{ '--n': n } as CSSProperties}
                          onPointerEnter={(e) => {
                            if (e.pointerType === 'mouse') point(i, sp.id);
                          }}
                          onPointerLeave={(e) => {
                            if (e.pointerType !== 'mouse') return;
                            point(i, null);
                            if (dismissed === key) setDismissed(null);
                          }}
                          onFocus={() => point(i, sp.id)}
                          onBlur={(e) => {
                            if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                            // Leaving a label by keyboard puts its bubble away.
                            point(i, null);
                            if (isOpen) setOpen(null);
                            if (dismissed === key) setDismissed(null);
                          }}
                        >
                          {sp.direct ? (
                            <a
                              href={sp.direct.href}
                              onClick={follow(i, sp.id, sp.direct)}
                              className="story-chip story-chip-go"
                              aria-describedby={detailId}
                            >
                              {sp.label}
                              <span aria-hidden="true" className="story-chip-icon">
                                →
                              </span>
                            </a>
                          ) : ready ? (
                            // A disclosure: Enter, Space or a tap opens the
                            // bubble. Its sentence follows in the page, so it
                            // is read in order and not as a description.
                            <button
                              type="button"
                              className="story-chip"
                              aria-expanded={isOpen}
                              aria-controls={bubble}
                              onClick={() => {
                                setOpen(isOpen ? null : key);
                                setDismissed(null);
                                stage.current?.setHot(i, isOpen ? null : sp.id);
                              }}
                            >
                              <span aria-hidden="true" className="story-chip-dot" />
                              {sp.label}
                            </button>
                          ) : (
                            // A plain page has nothing to open: a label.
                            <span className="story-chip">{sp.label}</span>
                          )}

                          {/* A door's bubble is only its tooltip, which is the
                              link's description: hidden from the tree so it is
                              not read twice. */}
                          <div id={bubble} className="story-bubble" aria-hidden={sp.direct ? true : undefined}>
                            {sp.detail ? (
                              <p id={detailId} className="story-bubble-text">
                                {sp.detail}
                              </p>
                            ) : null}
                            {sp.links && sp.links.length > 0 ? (
                              <ul role="list" className="story-bubble-links">
                                {sp.links.map((link) => (
                                  <li key={link.href}>
                                    {isPage(link.href) ? (
                                      <Link href={link.href} onClick={follow(i, sp.id, link)}>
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
          {entering ? `Opening ${entering}` : ''}
        </p>

        {/* Seven screens of scroll: the length of the walk. */}
        <div ref={track} className="story-track" aria-hidden="true">
          {STORY.map((s) => (
            <span key={s.key} />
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
