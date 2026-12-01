'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type FocusEvent, type MouseEvent } from 'react';
import { RoomLegal } from '@/components/rooms/RoomLegal';
import { plainClick } from '@/components/rooms/RoomNext';
import { BrandLogo } from '@/components/shell/BrandLogo';
import { ThemeToggle } from '@/components/shell/ThemeToggle';
import { Accent } from '@/components/ui/Accent';
import { StoryMap } from './StoryMap';
import { StoryStage, type StageHandle } from './StoryStage';
import { STOPS, STORY, STORY_PAGES, clampStop, stopAt, stopId, type StoryLink } from './story';
import type { Inset } from './world/createWorld';

/** Without JavaScript the map and the theme switch do nothing, so they go. */
const NO_SCRIPT_CSS = `.story-map-btn,.story-theme{display:none!important}`;

/**
 * How far along the walk the figure is, for how far a stop has been scrolled
 * (both 0..1). It sets off almost at once and arrives three-quarters of the
 * way through, while the next caption is still sliding up into place.
 */
const SET_OFF = 0.05;
const ARRIVE = 0.75;
function travel(scrolled: number): number {
  const t = Math.max(0, Math.min(1, (scrolled - SET_OFF) / (ARRIVE - SET_OFF)));
  return t * t * (3 - 2 * t);
}

/** Captions stack only when the tallest leaves this much of the stage clear. */
const STACK_MAX = 0.82;

/** A caption this wide sits under the scene; a narrower one sits beside it. */
const UNDER = 0.7;

/** A page link goes through the router; a mailto is a plain anchor. */
function StopLink({ link }: { link: StoryLink }) {
  return link.href.startsWith('mailto:') ? (
    <a href={link.href}>{link.label}</a>
  ) : (
    <Link href={link.href}>{link.label}</Link>
  );
}

/**
 * Story mode: the homepage as a walk along a chain of islands.
 *
 * The page is seven sections, one a screen tall, in ordinary document flow.
 * Behind them the scene is pinned. Scrolling the page is what moves the
 * figure: this component reads how far the page has scrolled and tells the
 * scene where along the path that is. On a phone that is a thumb on the page;
 * on a desktop the wheel, the keyboard or the scrollbar.
 *
 * Captions stack. Each section pins when it arrives, with its caption at the
 * foot of the screen, and the next one slides up over it. So a caption never
 * crosses the scene, and the walk is never hidden behind one. Stacking needs
 * the captions to be one height, which is measured here; until that has
 * happened, or where a caption is too tall for the screen, the sections are
 * left as plain flow.
 *
 * Safeguards (CLAUDE.md rule 3, story-mode exception) — do not remove them:
 * - The scroll is the browser's own. Nothing here listens for the wheel or a
 *   touch, prevents one, or snaps the page: it only reads `scrollY`. Space,
 *   Page Down, the arrow keys and the scrollbar all work as on any page.
 * - Every stop is real text in the flow, visible at rest, in the served HTML.
 *   Without JavaScript, or without the scene, it is a plain long page.
 * - Nothing plays on a timer. Stop scrolling and everything stops.
 * - The trail, the map and "Start the journey" are links to the stops'
 *   anchors, so they work without script and from the keyboard.
 */
export function StoryShell() {
  const [index, setIndex] = useState(0);
  const [hot, setHot] = useState(-1);
  // On once the captions are measured and fit: see the note on stacking above.
  const [stack, setStack] = useState(false);

  const stage = useRef<StageHandle>(null);
  const track = useRef<HTMLOListElement>(null);
  const meter = useRef<HTMLSpanElement>(null);
  /** The scroll position at which each stop is exactly in place. */
  const homes = useRef<number[]>([]);
  /** The stop the page is nearest, for code that runs outside a render. */
  const nearest = useRef(0);

  const last = STOPS - 1;

  // Read the scroll, tell the scene. One measurement of where the stops are,
  // then one cheap sum per frame while the page moves.
  useEffect(() => {
    const list = track.current;
    if (!list) return;
    const stops = Array.from(list.children).filter((el): el is HTMLElement => el instanceof HTMLElement);
    const cards = stops.map((el) => el.querySelector<HTMLElement>('.story-card'));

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
      stage.current?.setProgress(at);
      if (meter.current) meter.current.style.transform = `scaleX(${(at / last).toFixed(4)})`;
      const near = Math.round(at);
      nearest.current = near;
      setIndex((was) => (was === near ? was : near));
    };

    const measure = () => {
      // Where each stop is in place. Taken from the layout, not from where the
      // sections are on screen: a pinned section reports where it is pinned.
      // A stop is in place when it sits just under the bar, and the stylesheet
      // says how far down that is (0 where the bar is not pinned).
      const first = stops[0];
      const pin = first ? parseFloat(getComputedStyle(first).scrollMarginTop) || 0 : 0;
      const top = list.getBoundingClientRect().top + window.scrollY - pin;
      let run = 0;
      homes.current = stops.map((el) => {
        const home = top + run;
        run += el.offsetHeight;
        return home;
      });

      // The captions' own heights, without the shared one applied.
      list.style.removeProperty('--story-card-h');
      const tallest = Math.max(0, ...cards.map((c) => c?.offsetHeight ?? 0));
      const screen = stops[0]?.offsetHeight ?? 0;
      const fits = tallest > 0 && tallest <= screen * STACK_MAX;
      if (fits) list.style.setProperty('--story-card-h', `${tallest}px`);
      setStack(fits);

      // What each caption covers, so the scene can frame each island clear of it.
      const insets: Inset[] = stops.map((el, i) => {
        const card = cards[i];
        if (!card) return { left: 0, bottom: 0 };
        return card.offsetWidth > el.clientWidth * UNDER
          ? { left: 0, bottom: fits ? tallest : card.offsetHeight }
          : { left: card.offsetLeft - el.offsetLeft + card.offsetWidth + 16, bottom: 0 };
      });
      stage.current?.setInsets(insets);
      read();
    };

    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };

    measure();
    // Measure again whenever a caption changes size, not only the page: web
    // fonts landing, or a visitor's own text-spacing styles, make a caption
    // taller after the first measure. A stacked stop is a fixed screen high,
    // so a caption that outgrew it would be pinned with its top out of reach.
    // Measuring again either gives every caption the new height or, if that
    // no longer fits, drops back to plain flow.
    // What is watched is each caption's inner box: the card itself is held
    // at the shared height, so it would not report a caption getting shorter.
    const sizes = new ResizeObserver(measure);
    sizes.observe(list);
    for (const card of cards) {
      const inner = card?.firstElementChild;
      if (inner) sizes.observe(inner);
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', measure);
    };
  }, [last]);

  /**
   * Scrolls a stop into place. The figure walks there because the page moved.
   * A jump of more than two stops is made at once: gliding the page across
   * half the story would run the whole scene past in a second.
   */
  const scrollToStop = useCallback((stop: number, instant = false) => {
    const home = homes.current[stop];
    if (home === undefined) return;
    const far = Math.abs(stop - nearest.current) > 2;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: home, behavior: instant || far || calm ? 'auto' : 'smooth' });
  }, []);

  /**
   * Goes to a stop from a link: the trail, the map, "Start the journey". Focus
   * goes with it, to the stop's heading, so the next Tab carries on from there
   * and a screen reader says where it has landed. Without this, focus stays on
   * the link that was pressed, a screen or more away from what is now showing.
   */
  const goStop = useCallback(
    (stop: number) => {
      const at = clampStop(stop);
      scrollToStop(at);
      const heading = track.current?.children[at]?.querySelector<HTMLElement>('.story-title');
      heading?.focus({ preventScroll: true });
    },
    [scrollToStop],
  );

  /** A stop link: a real anchor, scrolled smoothly on a plain click. */
  const toStop = (stop: number) => (e: MouseEvent) => {
    if (!plainClick(e)) return;
    e.preventDefault();
    goStop(stop);
  };

  /**
   * Focus moving to a link in another stop, by Tab or by a screen reader's
   * cursor. Where the captions stack, that link may be underneath the caption
   * on show, and the browser, seeing it already "in view", would not scroll at
   * all: so bring its stop into place. Where they do not stack, the browser's
   * own scroll to the link is right, and is left alone (the stylesheet keeps
   * it clear of the bar).
   *
   * A press with a pointer is ignored: the visitor is already looking at what
   * they pressed.
   */
  const byPointer = useRef(false);
  const onPointerDown = () => {
    byPointer.current = true;
    window.setTimeout(() => {
      byPointer.current = false;
    }, 0);
  };
  const onFocus = (e: FocusEvent<HTMLOListElement>) => {
    if (byPointer.current || !stack) return;
    // Only links and buttons: a heading is focused by goStop, mid-scroll.
    if (!e.target.closest('a, button')) return;
    const stop = e.target.closest('.story-stop');
    const at = stop ? Array.prototype.indexOf.call(e.currentTarget.children, stop) : -1;
    const home = homes.current[at];
    if (home !== undefined && Math.abs(window.scrollY - home) > 8) scrollToStop(at, true);
  };

  return (
    <div data-tone="home" className="story" data-stack={stack ? '' : undefined}>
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
            each stop's own label say the same in words. */}
        <span className="story-meter" aria-hidden="true">
          <span ref={meter} />
        </span>
      </header>

      <main id="main" className="story-main">
        <StoryStage ref={stage} index={index} onPick={goStop} onHot={setHot} />

        <ol ref={track} role="list" className="story-track" onFocus={onFocus} onPointerDown={onPointerDown}>
          {STORY.map((s, i) => {
            const Heading = i === 0 ? 'h1' : 'h2';
            // Side links sit above a stop's page link, except at the last
            // stop, where the filled link leads.
            const more = s.more ? (
              <ul role="list" className="story-more">
                {s.more.map((m) => (
                  <li key={m.href}>
                    <StopLink link={m} />
                  </li>
                ))}
              </ul>
            ) : null;
            return (
              <li key={s.key} id={stopId(s)} className="story-stop">
                <div className="story-card">
                  {/* The caption's own height, whatever height the card is
                      given: this is what StoryShell watches for changes. */}
                  <div className="story-card-in">
                    <p className="story-eyebrow">{s.eyebrow}</p>
                    {/* Focusable from script only: goStop lands here. */}
                    <Heading className="story-title" tabIndex={-1}>
                      <Accent text={s.title} accent={s.accent} tone="chrome" />
                    </Heading>

                    {s.parts ? (
                      <p className="story-body">
                        {s.parts.map((part, k) => (
                          <span key={part.word}>
                            <span className="story-part" data-hot={i === index && k === hot ? '' : undefined}>
                              {part.text}
                            </span>{' '}
                          </span>
                        ))}
                      </p>
                    ) : (
                      <p className="story-body">{s.body}</p>
                    )}

                    {i !== last ? more : null}

                    {i === 0 ? (
                      <>
                        <a href={`#${stopId(stopAt(1))}`} className="story-go" onClick={toStop(1)}>
                          Start the journey <span aria-hidden="true">↓</span>
                        </a>
                        <p className="story-hint">Or scroll: the page is the path.</p>
                      </>
                    ) : null}

                    {s.page ? (
                      // The last stop is where the story has been heading, so
                      // its link is the filled one.
                      <Link href={s.page.href} className={i === last ? 'story-go' : 'story-page'}>
                        {s.page.label} <span aria-hidden="true">→</span>
                      </Link>
                    ) : null}

                    {i === last ? more : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>

        {/* Without JavaScript there is no map, so the pages are listed here. */}
        <noscript>
          <nav aria-label="Pages" className="story-pages">
            <ul role="list" className="story-more">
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
    </div>
  );
}
