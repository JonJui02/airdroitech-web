import Link from 'next/link';
import { BrandLogo } from '@/components/shell/BrandLogo';
import { ThemeToggle } from '@/components/shell/ThemeToggle';
import { FLAGS } from '@/lib/flags';

/**
 * The console's top bar: the logo and the theme switch, and, while the
 * story-mode homepage is under review, a link to its preview.
 *
 * Room navigation lives on the dial alone (design review, 2026-09-28: one
 * navigation on the homepage, not three), so this bar carries no room cells.
 */
export function RoomHeader({ compact = false }: { compact?: boolean }) {
  return (
    <header
      className={`relative z-[3] flex flex-none items-center justify-between gap-3 border-b border-chrome-line ${
        compact ? 'min-h-[56px] px-[20px]' : 'min-h-[64px] px-[32px]'
      }`}
    >
      <Link href="/" aria-label="AirdroiTech home" className="flex min-h-tap flex-none items-center">
        <BrandLogo height={compact ? '22px' : '26px'} />
      </Link>
      <div className="flex items-center gap-2">
        {FLAGS.storyPreviewUrl ? <StoryPreviewLink href={FLAGS.storyPreviewUrl} compact={compact} /> : null}
        <ThemeToggle className="-mr-2 text-chrome-body hover:text-chrome-link" />
      </div>
    </header>
  );
}

/**
 * TEMPORARY: the way to the story-mode homepage under review. See
 * FLAGS.storyPreviewUrl in src/lib/flags.ts for where it points and how to
 * turn it off. It opens in a new tab, so this page stays open for comparison.
 */
function StoryPreviewLink({ href, compact }: { href: string; compact: boolean }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex min-h-tap items-center gap-2 whitespace-nowrap border-[1.5px] border-[color:var(--btn2-border)] font-semibold text-chrome-link transition-colors duration-200 hover:border-[color:var(--btn2-border-hover)] ${
        compact ? 'px-3 text-[13px]' : 'px-4 text-[14px]'
      }`}
    >
      {/* One line on a phone: the tag and the long label are desktop only. */}
      {compact ? null : (
        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-chrome-meta">Preview</span>
      )}
      {compact ? 'Preview the 3D site' : 'See the new 3D homepage'}
      <span aria-hidden="true">↗</span>
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
