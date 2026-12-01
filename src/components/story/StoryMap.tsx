'use client';

import Link from 'next/link';
import { useRef } from 'react';
import { plainClick } from '@/components/rooms/RoomNext';
import { COMPANY_LINE } from '@/lib/site';
import { STORY, STORY_PAGES, stopId } from './story';

/**
 * The map: every stop of the journey, and every page of the site.
 *
 * It is the way round the story. A visitor who wants a normal website opens
 * it and goes straight to a page; one who is lost in the story jumps to any
 * stop without scrolling to it. On phones it is also where the trail lives,
 * since seven 44px targets do not fit in the top bar.
 *
 * A native <dialog> opened with showModal(): the browser supplies the focus
 * trap, Escape to close, and the return of focus to the button.
 */
export function StoryMap({ index, onGo }: { index: number; onGo: (stop: number) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => dialog.current?.close();

  return (
    <>
      <button
        type="button"
        className="story-map-btn"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path
            d="M9 4 3 6.5v13.5L9 17.5l6 2.5 6-2.5V4l-6 2.5L9 4Zm0 0v13.5M15 6.5V20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </svg>
        Map
      </button>

      <dialog
        ref={dialog}
        className="story-map"
        aria-labelledby="story-map-title"
        // A click on the backdrop lands on the dialog itself, not its sheet.
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
      >
        <div className="story-map-sheet">
          <div className="flex items-center justify-between gap-4">
            <h2 id="story-map-title" className="font-display text-[26px] font-bold leading-none tracking-[-0.02em] text-chrome-ink">
              Map
            </h2>
            <button
              type="button"
              onClick={close}
              aria-label="Close the map"
              className="-mr-3 inline-flex min-h-tap min-w-tap items-center justify-center text-[24px] leading-none text-chrome-body hover:text-chrome-link"
            >
              <span aria-hidden="true">×</span>
            </button>
          </div>

          <h3 className="story-map-label">The journey</h3>
          <ol role="list" className="story-map-list">
            {STORY.map((s, i) => (
              <li key={s.key}>
                {/* A real anchor to the stop; a plain click scrolls there smoothly. */}
                <a
                  href={`#${stopId(s)}`}
                  aria-current={i === index ? 'step' : undefined}
                  onClick={(e) => {
                    const plain = plainClick(e);
                    if (plain) e.preventDefault();
                    // Close first: closing hands focus back to the Map button,
                    // and onGo then moves it on to the stop.
                    close();
                    if (plain) onGo(i);
                  }}
                >
                  <span className="story-map-num">{i === 0 ? 'Start' : `Stop ${i}`}</span>
                  <span className="min-w-0 flex-1">{s.title}</span>
                  <span aria-hidden="true" className="text-chrome-link">
                    →
                  </span>
                </a>
              </li>
            ))}
          </ol>

          <h3 className="story-map-label">Or go straight to a page</h3>
          <ul role="list" className="story-map-pages">
            {STORY_PAGES.map((p) => (
              <li key={p.href}>
                <Link href={p.href}>{p.label}</Link>
              </li>
            ))}
          </ul>

          <p className="mt-[22px] font-mono text-[10.5px] uppercase tracking-[0.12em] text-chrome-meta">
            {COMPANY_LINE}
          </p>
        </div>
      </dialog>
    </>
  );
}
