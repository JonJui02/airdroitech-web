'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { RoomLegal } from '@/components/rooms/RoomLegal';
import { BrandLogo } from '@/components/shell/BrandLogo';
import { ThemeToggle } from '@/components/shell/ThemeToggle';
import { Accent } from '@/components/ui/Accent';
import { StoryMap } from './StoryMap';
import { StoryStage } from './StoryStage';
import { PLAY_HOLD_S, STOPS, STORY, STORY_PAGES, clampStop, stopAt, type StoryLink } from './story';

/**
 * Without JavaScript the story is a plain page: every stop, one after the
 * other, with its links, then the list of pages. Controls that need script
 * are removed rather than left dead.
 */
const NO_SCRIPT_CSS = `
.story{display:block!important;height:auto!important;overflow:visible!important}
.story-main{display:block!important}
.story-stage{height:46vh;min-height:240px}
.story-dock{position:static!important;width:auto!important;max-height:none!important;border:0!important}
.story-caption{overflow:visible!important}
.story-caption li[hidden]{display:block!important}
.story-caption ol>li+li{margin-top:28px;padding-top:28px;border-top:1px solid var(--chrome-line)}
.story-controls,.story-trail,.story-map-btn,.story-start,.story-theme{display:none!important}
.story-foot{display:block!important;position:static!important;padding:8px 20px 24px}
`;

/** Arrow keys belong to these widgets when one of them has focus. */
const ARROW_WIDGETS =
  '[role=slider],[role=tab],[role=tablist],[role=menu],[role=menubar],[role=listbox],[role=radiogroup],[role=spinbutton],[role=tree],[role=grid]';

/** A page link goes through the router; a mailto is a plain anchor. */
function StopLink({ link, className }: { link: StoryLink; className?: string }) {
  return link.href.startsWith('mailto:') ? (
    <a href={link.href} className={className}>
      {link.label}
    </a>
  ) : (
    <Link href={link.href} className={className}>
      {link.label}
    </Link>
  );
}

/**
 * Story mode: the homepage as a walk along a chain of islands.
 *
 * The deck "The Airdroitechie Journey" told this story to one reviewer. Here
 * the visitor is the figure, and each island answers one question they would
 * ask, in the order they would ask it.
 *
 * One integer, the current stop, drives everything: which caption shows, where
 * the figure walks, what the trail and the map mark. The scene (StoryStage) is
 * decoration over that state, and can fail without taking anything with it.
 *
 * Safeguards (CLAUDE.md rule 3, story-mode exception) — do not remove them:
 * - All seven stops are in the served HTML; inactive ones carry `hidden`, the
 *   same way the dial's rooms did. Without JavaScript they all show.
 * - Nothing advances on a timer unless the visitor presses Play. Play stops on
 *   any input, when focus enters the caption, when the tab is hidden and at
 *   the last stop, and is not offered under reduced motion.
 * - Every stop is reachable by keyboard and by a control of 44px or more.
 * - The wheel and vertical touch are never captured.
 */
export function StoryShell() {
  const [index, setIndex] = useState(0);
  const [hot, setHot] = useState(-1);
  const [playing, setPlaying] = useState(false);
  // Off until hydration has checked the motion preference.
  const [canPlay, setCanPlay] = useState(false);
  // True once the visitor has moved: nothing is announced on load.
  const [moved, setMoved] = useState(false);

  const nextButton = useRef<HTMLButtonElement>(null);

  const last = STOPS - 1;
  const atEnd = index === last;

  /** Any move the visitor makes themselves ends Play. */
  const go = useCallback((stop: number) => {
    setPlaying(false);
    setMoved(true);
    setIndex(clampStop(stop));
  }, []);

  const stepBy = useCallback((dir: 1 | -1) => {
    setPlaying(false);
    setMoved(true);
    setIndex((i) => clampStop(i + dir));
  }, []);

  const togglePlay = () => {
    if (!playing && atEnd) setIndex(0);
    setPlaying((p) => !p);
  };

  /**
   * "Start the journey" sits inside the stop it leaves, so it is about to be
   * hidden with focus on it. Hand focus to Next, the control that carries on.
   */
  const start = () => {
    stepBy(1);
    nextButton.current?.focus();
  };

  // Play: hold each stop, then walk on. Stops by itself at the end.
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      if (index >= last) setPlaying(false);
      else setIndex(index + 1);
    }, PLAY_HOLD_S * 1000);
    return () => window.clearTimeout(timer);
  }, [playing, index, last]);

  // Play is motion on a timer: never under reduced motion, never unwatched.
  useEffect(() => {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      setCanPlay(!calm.matches);
      if (calm.matches) setPlaying(false);
    };
    const onHide = () => {
      if (document.hidden) setPlaying(false);
    };
    sync();
    calm.addEventListener('change', sync);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      calm.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, []);

  // Arrow keys step the story, unless the visitor is typing, a widget that
  // uses arrows has focus, or a dialog is up.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const t = e.target instanceof HTMLElement ? e.target : null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (t?.closest(ARROW_WIDGETS)) return;
      if (document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;
      e.preventDefault();
      stepBy(e.key === 'ArrowRight' ? 1 : -1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [stepBy]);

  // One short line for screen readers when the visitor changes stop. Silent on
  // load, and silent under Play so the story does not talk over its listener.
  const where = index === 0 ? 'Start' : `Stop ${index} of ${last}`;
  const status = moved && !playing ? `${where}: ${stopAt(index).title}` : '';

  return (
    <div data-tone="home" className="story">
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
          <ol>
            {STORY.map((s, i) => (
              <li key={s.key}>
                <button
                  type="button"
                  aria-current={i === index ? 'step' : undefined}
                  data-done={i < index ? '' : undefined}
                  onClick={() => go(i)}
                >
                  <span className="story-trail-dot" aria-hidden="true" />
                  {s.short}
                </button>
              </li>
            ))}
          </ol>
        </nav>

        <div className="flex flex-none items-center">
          <StoryMap index={index} onGo={go} />
          <ThemeToggle className="story-theme text-chrome-body hover:text-chrome-link" />
        </div>
      </header>

      <main id="main" className="story-main">
        {/* The page's h1 is the Start stop's title. When another stop is
            showing, that one is hidden with its stop, so this copy keeps one h1
            in the accessibility tree at all times. */}
        {index !== 0 ? <h1 className="sr-only">{stopAt(0).title}</h1> : null}

        <StoryStage index={index} onPick={go} onStep={stepBy} onHot={setHot} />

        <div className="story-dock">
          {/* Focusable: on short screens it scrolls, and a keyboard has to be
              able to scroll it. Focus inside it means someone is reading, so
              Play stops. */}
          <section
            className="story-caption"
            aria-label="The story"
            tabIndex={0}
            onFocus={() => setPlaying(false)}
          >
            <ol>
              {STORY.map((s, i) => {
                const Heading = i === 0 ? 'h1' : 'h2';
                // Side links sit above a stop's page link, except at the last
                // stop, where the filled link leads.
                const more = s.more ? (
                  <ul className="story-more">
                    {s.more.map((m) => (
                      <li key={m.href}>
                        <StopLink link={m} />
                      </li>
                    ))}
                  </ul>
                ) : null;
                return (
                  <li key={s.key} hidden={i !== index}>
                    <p className="story-eyebrow">{s.eyebrow}</p>
                    <Heading className="story-title">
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
                      <button type="button" className="story-go story-start" onClick={start}>
                        Start the journey <span aria-hidden="true">→</span>
                      </button>
                    ) : null}

                    {s.page ? (
                      // The last stop is where the story has been heading, so
                      // its link is the filled one.
                      <Link href={s.page.href} className={i === last ? 'story-go' : 'story-page'}>
                        {s.page.label} <span aria-hidden="true">→</span>
                      </Link>
                    ) : null}

                    {i === last ? more : null}
                  </li>
                );
              })}
            </ol>

            {/* Without JavaScript there is no map, so the pages are listed here. */}
            <noscript>
              <nav aria-label="Pages" className="mt-[28px] border-t border-chrome-line pt-[20px]">
                <ul className="story-more">
                  {STORY_PAGES.map((p) => (
                    <li key={p.href}>
                      <a href={p.href}>{p.label}</a>
                    </li>
                  ))}
                </ul>
              </nav>
            </noscript>
          </section>

          <p role="status" className="sr-only">
            {status}
          </p>

          <div className="story-controls" role="group" aria-label="Story controls">
            {/* aria-disabled, not disabled: a disabled button drops the focus
                that was on it when the visitor steps back to the start. */}
            <button
              type="button"
              className="story-btn"
              onClick={() => {
                if (index > 0) stepBy(-1);
              }}
              aria-disabled={index === 0}
              aria-label="Back"
            >
              <span aria-hidden="true">←</span>
              <span className="story-btn-label">Back</span>
            </button>

            <p className="story-readout">
              <span>{where}</span>
              <span className="story-meter" aria-hidden="true">
                <span style={{ transform: `scaleX(${index / last})` }} />
              </span>
            </p>

            {canPlay ? (
              <button
                type="button"
                className="story-btn"
                onClick={togglePlay}
                aria-label={playing ? 'Pause the story' : 'Play the story'}
              >
                <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" focusable="false" fill="currentColor">
                  {playing ? <path d="M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z" /> : <path d="M4 2.5v11L13 8z" />}
                </svg>
                <span className="story-btn-label">{playing ? 'Pause' : 'Play'}</span>
              </button>
            ) : null}

            <button
              ref={nextButton}
              type="button"
              className="story-btn story-btn-next"
              onClick={() => (atEnd ? go(0) : stepBy(1))}
            >
              {atEnd ? 'Start again' : 'Next'}
              <span aria-hidden="true">{atEnd ? '↺' : '→'}</span>
            </button>
          </div>
        </div>
      </main>

      <footer className="story-foot">
        <RoomLegal />
      </footer>
    </div>
  );
}
