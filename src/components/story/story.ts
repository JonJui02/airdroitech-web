import { EMAIL } from '@/lib/site';

/**
 * The seven stops of the story-mode homepage.
 *
 * Server-safe on purpose: no 'use client'. StoryShell renders every stop into
 * the served HTML, so this file is the whole homepage's copy.
 *
 * Copy status (content-steward review, 2026-11-27). Body copy is built from
 * sentences the site already publishes; each stop's comment names its source.
 * `needs-signoff` marks a stop whose framing or wording still waits on a
 * decision. The deck presented to Saiful ("The Airdroitechie Journey") said
 * more than the repo can prove; those lines are held back and listed in
 * docs/STORY-MODE-PLAN.md section 8, ready to restore once cleared. Do not add
 * figures, counts or names here.
 *
 * Left out deliberately:
 * - Mini BMS and Services: no approved public copy, no page.
 * - Any count of roles, and the word "open" for them: docs/OPEN-DECISIONS.md #4.
 * - "Polyaire's R&D arm": on the cut list in the content proposal.
 * - Deck-only claims with no repo source: "from your first week", "AI as an
 *   everyday tool", "customers in Australia", "one office", "one form".
 */

export interface StoryLink {
  label: string;
  href: string;
}

/** A phrase in the body that lights up with its monument on the island. */
export interface StoryPart {
  /** The word on the island's label. */
  word: string;
  text: string;
}

export interface StoryStop {
  key: 'start' | 'name' | 'team' | 'work' | 'life' | 'roles' | 'join';
  /** One word, for the trail and the map. */
  short: string;
  eyebrow: string;
  title: string;
  /** The one word of the title set in the accent colour. */
  accent?: string;
  /** Plain body copy. Omitted when `parts` carries the body instead. */
  body?: string;
  parts?: readonly StoryPart[];
  /** The page this stop previews. */
  page?: StoryLink;
  /** Further links, shown as a row under the body. */
  more?: readonly StoryLink[];
  /** Tags floated over the island. Decorative: the caption says the same. */
  tags: readonly string[];
  status: 'live' | 'needs-signoff';
}

// "AirdroiTechie" for people, as the rest of the site spells it; the lower-case
// form lives only inside the quoted brand phrase at the last stop.
export const STORY_TITLE = 'The AirdroiTechie journey';

export const STORY: readonly StoryStop[] = [
  {
    key: 'start',
    short: 'Start',
    eyebrow: STORY_TITLE,
    // Brand phrase, and the homepage's h1 before this change: kept for parity.
    title: 'Programming Intelligence',
    accent: 'Intelligence',
    // First sentence: HERO_DECK, the homepage's signed-off deck line.
    body: 'We’re AirdroiTech, in Shah Alam: software and product development for smart home technologies, business solutions and artificial intelligence. Follow the journey to see who we are, what we work on and where you could fit.',
    tags: ['Start here'],
    status: 'live',
  },
  {
    key: 'name',
    short: 'Name',
    eyebrow: 'Stop 1 · Who we are',
    title: 'What our name means to us',
    accent: 'to us',
    // Always framed as what the name means to the people who work here, never
    // as the founders' intent (content proposal, honesty rule).
    parts: [
      { word: 'Air', text: 'Air is what we care for.' },
      { word: 'Droi', text: 'Droi is the intelligence we program into it.' },
      { word: 'Tech', text: 'Tech is how we build it, properly.' },
    ],
    tags: ['Air', 'Droi', 'Tech'],
    status: 'needs-signoff',
  },
  {
    key: 'team',
    short: 'Team',
    eyebrow: 'Stop 2 · The team',
    title: 'Who would you work with?',
    accent: 'work with?',
    // Engineering and Shared Services: careers-copy.ts. AirMate: named on the
    // About page; "supports customers" is the anniversary dialog's claim. The
    // three-team grouping itself is the content proposal's, hence needs-signoff.
    body: 'Engineering brings together software and electronics engineers. AirMate supports the customers who use the products. Shared Services is the back office for Polyaire’s finance and sales departments: accounts, inventory and sales support.',
    // "About", not "Meet": the page shows the team, it names no one.
    page: { label: 'About the team', href: '/what-we-do/' },
    tags: ['Engineering', 'AirMate', 'Shared Services'],
    status: 'needs-signoff',
  },
  {
    key: 'work',
    short: 'Work',
    eyebrow: 'Stop 3 · Our work',
    title: 'What would you work on?',
    accent: 'work on?',
    // "work on", never "build" or "created" (content proposal rule 1). But
    // panes/copy.ts records an earlier CEO direction against any "our team"
    // framing, so the title and first sentence need a ruling: needs-signoff.
    // Product descriptors: PRODUCTS in src/lib/site.ts. Kept to one sentence:
    // this is the longest caption, and on a phone every caption takes its
    // height, so each line here costs the scene a line at every stop.
    body: 'AirTouch, AirTouch Beam and PolyPlan are Polyaire Group products that our teams work on: smart home climate control, a smart companion for split-system air conditioners, and CAD software for HVAC professionals.',
    page: { label: 'All projects', href: '/projects/' },
    more: [
      { label: 'AirTouch', href: '/projects/airtouch/' },
      { label: 'AirTouch Beam', href: '/projects/airtouch-beam/' },
      { label: 'PolyPlan', href: '/projects/polyplan/' },
    ],
    tags: ['PolyPlan', 'AirTouch', 'AirTouch Beam'],
    status: 'needs-signoff',
  },
  {
    key: 'life',
    short: 'Life',
    eyebrow: 'Stop 4 · Life here',
    title: 'Would you like it here?',
    accent: 'like it here?',
    // Values: brand phrase, kept exactly. Internship and Switch Championship:
    // careers-copy.ts. The deck's "first week" and AI lines are held back.
    body: 'Quality. Integrity. Kindness. Those are our values. Interns get real-life work experience in their roles, and there is a Switch Championship, hosted by AirdroiTech.',
    page: { label: 'Life at AirdroiTech', href: '/careers/' },
    tags: ['Quality', 'Integrity', 'Kindness', 'Switch Championship'],
    status: 'live',
  },
  {
    key: 'roles',
    short: 'Roles',
    eyebrow: 'Stop 5 · Roles',
    title: 'Is there a role for you?',
    accent: 'for you?',
    // The open-positions page's own description, nothing added.
    body: 'Roles across Engineering and Shared Services, with how to apply.',
    page: { label: 'See the roles and how to apply', href: '/careers/open-positions/' },
    tags: ['Engineering', 'Shared Services'],
    status: 'live',
  },
  {
    key: 'join',
    short: 'Join',
    eyebrow: 'Last stop · Join us',
    title: 'Be an ‘Airdroitechie’',
    accent: '‘Airdroitechie’',
    // The open-positions page's own instruction, including the "still
    // available" clause: the site does not promise that a role is open.
    body: `To apply, or to check a role is still available, email your CV to ${EMAIL} with the role in the subject line. Have a different question? Talk to the team.`,
    page: { label: 'See the roles and how to apply', href: '/careers/open-positions/' },
    more: [
      // Same subject line as the Careers page's "Email your CV" button.
      { label: 'Email your CV', href: `mailto:${EMAIL}?subject=${encodeURIComponent('Job application')}` },
      { label: 'Talk to the team', href: '/get-in-touch/' },
    ],
    tags: ['Email your CV'],
    status: 'live',
  },
];

export const STOPS = STORY.length;

/** Every page of the site, for the map sheet: the way round the story. */
export const STORY_PAGES: readonly StoryLink[] = [
  { label: 'About', href: '/what-we-do/' },
  { label: 'Projects', href: '/projects/' },
  { label: 'Career', href: '/careers/' },
  { label: 'Roles', href: '/careers/open-positions/' },
  { label: 'Contact', href: '/get-in-touch/' },
  { label: 'Privacy', href: '/data-protection-and-privacy-policy/' },
];

/** A stop's anchor on the page: the trail, the map and "Start" all link to it. */
export const stopId = (stop: StoryStop) => `stop-${stop.key}`;

export const clampStop = (i: number) => Math.max(0, Math.min(STOPS - 1, i));

/** Checked access: `noUncheckedIndexedAccess` is on. */
export function stopAt(i: number): StoryStop {
  const s = STORY[i];
  if (s === undefined) throw new RangeError(`stop ${i} is outside 0..${STOPS - 1}`);
  return s;
}
