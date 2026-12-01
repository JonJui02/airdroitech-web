import { EMAIL, PRODUCTS } from '@/lib/site';

/**
 * The seven stops of the story-mode homepage, and what can be touched on each.
 *
 * Server-safe on purpose: no 'use client'. StoryShell renders every stop into
 * the served HTML, so this file is the whole homepage's copy.
 *
 * There is no caption card. Each stop has a short heading over the sky, and
 * the rest of its copy lives on the island: every spot is a label pinned to a
 * 3D object, and opens a bubble with that object's sentence and, where there
 * is one, a link. A spot with `direct` set is itself the link: the figure
 * walks into the object and the page opens.
 *
 * Copy status (content-steward review, 2026-11-27). Sentences are ones the
 * site already publishes; each comment names its source. `needs-signoff` marks
 * a stop whose framing or wording still waits on a decision. The deck
 * presented to Saiful ("The Airdroitechie Journey") said more than the repo
 * can prove; those lines are held back and listed in docs/STORY-MODE-PLAN.md
 * section 8. Do not add figures, counts or names here.
 *
 * Left out deliberately:
 * - Mini BMS and Services: no approved public copy, no page.
 * - Any count of roles, and the word "open" for them: docs/OPEN-DECISIONS.md #4.
 * - "Polyaire's R&D arm": on the cut list in the content proposal.
 * - Deck-only claims with no repo source: "from your first week", "AI as an
 *   everyday tool", "customers in Australia", "one office", "one form".
 *
 * The hints ("Tap each part of the name") are interface copy: they say what a
 * control does, and state no fact.
 */

export interface StoryLink {
  label: string;
  href: string;
  /**
   * Walk in: the figure crosses to the spot's object, the camera follows it
   * in, and then the page opens. Only for links to pages of this site.
   */
  enter?: boolean;
}

/** Something on an island that can be touched. */
export interface StorySpot {
  /** Matches the anchor of the same id on this stop's island (world/scenery.ts). */
  id: string;
  /** The label pinned over the object. Also the control's accessible name. */
  label: string;
  /** The sentence the bubble shows. */
  detail?: string;
  /** Links in the bubble. */
  links?: readonly StoryLink[];
  /**
   * The label is itself this link, and opens no bubble: the doors. `detail`,
   * if any, shows as a tooltip on hover and focus.
   */
  direct?: StoryLink;
}

export interface StoryStop {
  key: 'start' | 'name' | 'team' | 'work' | 'life' | 'roles' | 'join';
  /** One word, for the trail and the map. */
  short: string;
  eyebrow: string;
  title: string;
  /** The one word of the title set in the accent colour. */
  accent?: string;
  /** One short line under the title. Most stops have none: the island speaks. */
  lede?: string;
  /** What to try here, in a few words. */
  hint?: string;
  spots: readonly StorySpot[];
  status: 'live' | 'needs-signoff';
}

// "AirdroiTechie" for people, as the rest of the site spells it; the lower-case
// form lives only inside the quoted brand phrase at the last stop.
export const STORY_TITLE = 'The AirdroiTechie journey';

const ROLES = '/careers/open-positions/';

/** A product's descriptor and page, from the one list the whole site shares. */
const product = (name: string) => PRODUCTS.find((p) => p.name === name);
const descriptor = (name: string) => product(name)?.descriptor ?? '';
const productHref = (name: string) => product(name)?.href ?? '/projects/';

export const STORY: readonly StoryStop[] = [
  {
    key: 'start',
    short: 'Start',
    eyebrow: STORY_TITLE,
    // Brand phrase, and the homepage's h1 before this change: kept for parity.
    title: 'Programming Intelligence',
    accent: 'Intelligence',
    // First sentence: HERO_DECK, the homepage's signed-off deck line.
    // One sentence, so the island keeps its room on the smallest phones.
    lede: 'We’re AirdroiTech, in Shah Alam: software and product development for smart home technologies, business solutions and artificial intelligence.',
    hint: 'Scroll to walk. Point at or tap what you meet on the way.',
    spots: [],
    status: 'live',
  },
  {
    key: 'name',
    short: 'Name',
    eyebrow: 'Stop 1 · Who we are',
    title: 'What our name means to us',
    accent: 'to us',
    hint: 'Point at or tap each part of the name.',
    // Always framed as what the name means to the people who work here, never
    // as the founders' intent (content proposal, honesty rule).
    spots: [
      { id: 'air', label: 'Air', detail: 'Air is what we care for.' },
      { id: 'droi', label: 'Droi', detail: 'Droi is the intelligence we program into it.' },
      { id: 'tech', label: 'Tech', detail: 'Tech is how we build it, properly.' },
    ],
    status: 'needs-signoff',
  },
  {
    key: 'team',
    short: 'Team',
    eyebrow: 'Stop 2 · The team',
    title: 'Who would you work with?',
    accent: 'work with?',
    hint: 'Point at a building to see what that team does. Press it to go in.',
    // Engineering and Shared Services: careers-copy.ts. AirMate: named on the
    // About page; "supports customers" is the anniversary dialog's claim. The
    // three-team grouping itself is the content proposal's, hence needs-signoff.
    spots: [
      {
        id: 'engineering',
        label: 'Engineering',
        detail: 'Engineering brings together software and electronics engineers.',
        links: [{ label: 'About the team', href: '/what-we-do/', enter: true }],
      },
      {
        id: 'airmate',
        label: 'AirMate',
        detail: 'AirMate supports the customers who use the products.',
        links: [{ label: 'About the team', href: '/what-we-do/', enter: true }],
      },
      {
        id: 'shared',
        label: 'Shared Services',
        detail:
          'Shared Services is the back office for Polyaire’s finance and sales departments: accounts, inventory and sales support.',
        links: [{ label: 'About the team', href: '/what-we-do/', enter: true }],
      },
    ],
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
    // framing, so the title and this line need a ruling: needs-signoff.
    lede: 'Three Polyaire Group products our teams work on.',
    hint: 'Point at a project to see what it is. Press it to open it.',
    // Descriptors and pages: PRODUCTS in src/lib/site.ts.
    spots: [
      {
        id: 'polyplan',
        label: 'PolyPlan',
        detail: `${descriptor('PolyPlan')}.`,
        links: [{ label: 'Open PolyPlan', href: productHref('PolyPlan'), enter: true }],
      },
      {
        id: 'airtouch',
        label: 'AirTouch',
        detail: `${descriptor('AirTouch')}.`,
        links: [{ label: 'Open AirTouch', href: productHref('AirTouch'), enter: true }],
      },
      {
        id: 'beam',
        label: 'AirTouch Beam',
        detail: `${descriptor('AirTouch Beam')}.`,
        links: [{ label: 'Open AirTouch Beam', href: productHref('AirTouch Beam'), enter: true }],
      },
    ],
    status: 'needs-signoff',
  },
  {
    key: 'life',
    short: 'Life',
    eyebrow: 'Stop 4 · Life here',
    title: 'Would you like it here?',
    accent: 'like it here?',
    // Internship line and Switch Championship: careers-copy.ts. Values: brand
    // phrase, kept exactly, with no gloss. The deck's "first week" and AI lines
    // are held back.
    lede: 'Interns get real-life work experience in their roles.',
    hint: 'Point at the pillars or the screen. Press to go in.',
    spots: [
      {
        id: 'values',
        label: 'Our values',
        detail: 'Quality. Integrity. Kindness.',
        links: [{ label: 'Life at AirdroiTech', href: '/careers/', enter: true }],
      },
      {
        id: 'switch',
        label: 'Switch Championship',
        detail: 'Hosted by AirdroiTech. Play for fun, or competitively.',
        links: [{ label: 'Life at AirdroiTech', href: '/careers/', enter: true }],
      },
    ],
    status: 'live',
  },
  {
    key: 'roles',
    short: 'Roles',
    eyebrow: 'Stop 5 · Roles',
    title: 'Is there a role for you?',
    accent: 'for you?',
    // The open-positions page's own description, nothing added.
    lede: 'Roles across Engineering and Shared Services, with how to apply.',
    hint: 'Press a door to walk in.',
    spots: [
      {
        id: 'engineering',
        label: 'Engineering roles',
        detail: 'Walk in to see the roles and how to apply.',
        direct: { label: 'Engineering roles', href: ROLES, enter: true },
      },
      {
        id: 'shared',
        label: 'Shared Services roles',
        detail: 'Walk in to see the roles and how to apply.',
        direct: { label: 'Shared Services roles', href: ROLES, enter: true },
      },
    ],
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
    lede: `To apply, or to check a role is still available, email your CV to ${EMAIL} with the role in the subject line.`,
    hint: 'Press the gate to walk through and apply.',
    spots: [
      {
        id: 'gate',
        label: 'See the roles and apply',
        detail: 'Walk through to the roles and how to apply.',
        direct: { label: 'See the roles and apply', href: ROLES, enter: true },
      },
      {
        id: 'sign',
        label: 'Get in touch',
        detail: 'Have a different question? Talk to the team.',
        links: [
          // Same subject line as the Careers page's "Email your CV" button.
          { label: 'Email your CV', href: `mailto:${EMAIL}?subject=${encodeURIComponent('Job application')}` },
          { label: 'Talk to the team', href: '/get-in-touch/', enter: true },
        ],
      },
    ],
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

/** The id of a spot's bubble, for aria-describedby. */
export const spotId = (stop: StoryStop, spot: StorySpot) => `spot-${stop.key}-${spot.id}`;

export const clampStop = (i: number) => Math.max(0, Math.min(STOPS - 1, i));

/** Checked access: `noUncheckedIndexedAccess` is on. */
export function stopAt(i: number): StoryStop {
  const s = STORY[i];
  if (s === undefined) throw new RangeError(`stop ${i} is outside 0..${STOPS - 1}`);
  return s;
}
