# AirdroiTech Website — Revamp 2.0

React/Next.js rebuild of `airdroitech.com`, deployed on Vercel, pointed at the
existing domain. Company: **AirdroiTech Sdn Bhd (1411956P)**, Shah Alam,
Selangor — the Malaysian R&D and software arm of **Polyaire** (Australia's
largest air-conditioning wholesale network).

Products the site exists to explain: **AirTouch** (smart home climate control),
**AirTouch Beam** (retrofits any split-system AC into a Matter smart device),
**PolyPlan** (HVAC CAD and quoting tool for Australian trades).

---

## Non-negotiables

These five rules override any other instruction in this repo. If a task
requires breaking one, stop and ask the user.

### 1. The palette is four colours, sampled from the logo

| Hex | Name | Job |
|---|---|---|
| `#2F7F59` | teal-600 | **Primary.** The only brand green legal for white body text (4.88:1). |
| `#4F9934` | green-600 | Brand mid-tone. Large type, icon fills, gradient midpoint, borders. |
| `#A0D233` | lime-500 | **Accent.** Always carries ink text. One instance per screen. |
| `#8E9093` | grey-400 | Wordmark grey. Structural: borders, dividers, disabled, 18px+ captions. |

Hard fails:

- White text on `#A0D233` — 1.79:1.
- `#A0D233` as a text colour on white — 1.79:1, at any size.
- White text on `#4F9934` at body size — 3.54:1. Use `teal-600`.
- `#8E9093` as body copy — 3.20:1. Use `grey-700` (`#424547`).
- A fifth hue. Semantic red/amber (`bad`, `warn`) are state only, never accents.

Tailwind's default palette is **deleted** in `tailwind.config.ts`, so
`bg-blue-500` does not compile. `npm run brand:check` fails the build on any
off-brand hex. Full criteria: `docs/BRAND.md`.

### 2. The logo does not change

`public/brand/` holds the supplied raster marks. An SVG redraw is a phase-5
deliverable, but the mark itself — shape, proportions, colours — is fixed.

### 3. No element's resting state is invisible

The legacy WordPress site parked sections at `opacity: 0` waiting on a scroll
observer that never fired at 375px, so **whole pages rendered blank on phones**.
That is the single defect this revamp exists to fix.

Content renders visible server-side. Reveal animation is opt-in enhancement
applied after hydration via `.reveal`, capped at 200ms, opacity and 8px
translate only, and skipped under `prefers-reduced-motion`. Never author
`opacity-0` as a resting state. No parallax, no scroll-jacking, no carousels
that hide content behind a gesture.

**Approved exception (user decision, 2026-09-13):** `src/components/ui/Carousel3D.tsx`
may auto-loop and respond to drag, because it keeps these safeguards: it
pauses on hover, focus, touch and when off screen; it has a pause button and
previous/next buttons plus arrow keys; under reduced motion it becomes a still
swipeable row; and every image is in the server HTML. Do not remove a
safeguard, and do not use the pattern anywhere else without asking.

**Approved exception (user decision, 2026-09-13):** `src/components/ui/TypeText.tsx`
types four headlines letter by letter (Programming Intelligence, We help you build
your future, Talk to the team, Be an ‘Airdroitechie’), about one second each.
Safeguards: the full heading is always in the server HTML and read whole by screen
readers; letters keep their space so nothing shifts; typing only runs when the
pre-paint script sets `tt-ready`, which it skips under reduced motion; and a CSS
failsafe shows the text after 2.5s if JavaScript never runs. Do not remove a
safeguard, and do not add typing to other headings without asking.

**Approved exception (user decision, 2026-09-13):** `src/components/ui/CountUp.tsx`
animates the homepage facts (Established 2021, 30+ AirdroiTechies, 3 products,
AU · MY): numbers count up from 0 and text decodes from blurred scramble, replaying
when the Home room reopens. Same safeguards as TypeText: the final value is in the
server HTML and read by screen readers; an invisible copy holds the size so nothing
shifts; it only animates under `tt-ready` (not set for reduced motion); and a CSS
failsafe shows the value after 2.5s if JavaScript never runs.

**Approved exception (user decision, 2026-09-24):** `src/components/ui/ScrollStage.tsx`
runs Apple-style scroll scenes built around the product imagery. On `/projects/`
each product is pinned while its image swings up out of 3D, lands flat and its
text steps in. A brand-teal glow blooms behind each image. Scroll position
drives it; nothing plays on a timer. Safeguards:
the tall stage, the pin and every transform are CSS scoped to `html.tt-ready`,
`prefers-reduced-motion: no-preference` and `min-height: 560px`, so layout is final
before first paint and reduced motion gets the plain page; the CSS default of
`--p` is the visible state, so no JavaScript means no motion; keyboard focus inside
a stage forces that visible state. Do not remove a safeguard, and do not pin other
pages without asking.

**Approved exception (user decision, 2026-09-28; extends the one above):**
`src/components/content/ProductHero.tsx` is each product page's hero (design
review 2026-09-28). The hero is pinned while the product stands up from a tilt and
grows, and the title shrinks into the corner; once the product lands, six numbered
points play in around it, 80 ms apart, then one button to the official site, about
0.8 s in all and with no further scrolling; scrolling back folds them away. The
product pages carry no long sections any more: the points are the page, and the
official site holds the detail. Safeguards: every point, the image and the link
are in the server HTML; the pin, the transforms and the hidden starting state are
CSS scoped to `html.tt-ready`, `prefers-reduced-motion: no-preference`,
`min-height: 560px` and `[data-armed]` (set only by the component's effect), so no
JavaScript, reduced motion or a short screen gets the plain page with every point
visible; each tween is 200 ms or less, transform and opacity only; keyboard focus
inside the scene shows its finished state. Do not remove a safeguard, and do not
add points or timed reveals elsewhere without asking.

**Approved exception (user decision, 2026-09-28):** `src/components/ui/Airflow.tsx`
draws the homepage background (design review 2026-09-28): thin teal and green
streamlines leave the dial like air from a vent, and a pulse of light runs along
them to the current room's next step (`[data-flow-target]`), re-aiming when the
dial turns. Safeguards: decorative and aria-hidden, nothing depends on it; without
JavaScript a static SVG of the streamlines is in the server HTML; under reduced
motion the canvas draws one still frame and the glow does not drift; capped at
30 fps and 2x pixel density, paused when the tab is hidden or the canvas is off
screen, and it drops to a still frame on a device that cannot keep up; teal and
green only, never lime. Do not remove a safeguard, and do not put it on other
pages without asking. Long pages get only `FlowLine.tsx`, a scroll-driven progress
line in the left gutter at 1024px and up, which has no timed motion.

**Proposed exception (branch `feat/story-mode-home`, 2026-11-26, revised 2026-12-02;
not yet approved — merging that pull request is the approval, and this heading
changes to "Approved" then):** `src/components/story/` is the story-mode homepage.
The visitor walks a figure along a chain of seven low-poly 3D islands, one per
question a candidate asks (who we are, the team, the work, life here, roles,
joining), ported from the deck "The Airdroitechie Journey". Scrolling moves the
figure, at a walking pace, breaking into a run if it is scrolled well ahead. There
is no caption card: each stop's heading floats over the sky, and the 3D objects
themselves are the interface (user request, 2026-12-01: "pure on the 3D design").
Pointing at an object, or its label, shows its sentence in a bubble, one at a time;
pressing one that leads somewhere walks the figure in (a door swings open), the
camera follows, the screen fades and the page opens; coming Back walks the figure
out again. The page itself is locked (user request, 2026-12-02): once ready,
`.story` is a fixed full-screen box that scrolls inside itself, so on a phone a
swipe walks the figure and nothing else slides. It replaces the dial console on
`/` while `FLAGS.story` is on; `NEXT_PUBLIC_FLAG_STORY=0` at build time brings the
dial back. Plan and copy status: `docs/STORY-MODE-PLAN.md`. Safeguards: every
heading, sentence and link is in the server HTML, and until the page has hydrated,
without JavaScript, and in a window too small to pin a stop it is a plain long
page with everything visible; once ready, stops other than the one on show are
clipped from view but stay in the page for screen readers, a shut bubble is
clipped and not hidden, and focus landing in another stop brings it into place;
every object that leads somewhere has a real link on its label; the scroll is the
browser's own, on an ordinary overflow box — nothing listens for the wheel or a
touch, prevents one, or snaps (the keys that would scroll the locked document are
passed to the box); nothing plays on a timer, so motion happens only while the
visitor scrolls, chooses an object, or comes Back from one; the stage holds an SVG
illustration until the canvas has drawn, and keeps it where WebGL is unavailable
and while a lost context is away, with the labels in a stack that still works;
under reduced motion the scene is stills, links to stops jump, and a door opens
its page at once with no walk in, no fade and no walk out; three.js loads in its
own chunks after first paint, the loop slows to 30 frames a second (20 on phones)
when nothing is travelling, stops when the tab is hidden or the canvas is off
screen, is capped at 2x pixel density, and steps down to stills on a device that
cannot keep up; brand tokens only and no lime in the scene, the one exception
being two product screenshots shown as the laptop's and the console's screens on
the Work island (owner decision 2026-12-01; images, not tokens; fetched only when
the figure is within a stop of that island). Do not remove a safeguard, do not
add autoplay or scroll snapping, do not add textures, and do not put the scene on
other pages without asking.

### 4. Every URL stays byte-identical

Ten legacy URLs, all with a trailing slash, all preserved — including the
awkward ones (`/what-we-do/` for About, `/get-in-touch/` for Contact). This is
why `trailingSlash: true` is set. **Never rename a route.** No redirects are
needed at cutover, and that is the point.

### 5. Never touch DNS or apex mail records

`airdroitech.com` routes company email through Proofpoint
(`mxa/mxb-009aec01.gslb.pphosted.com`, SPF `include:spf-009aec01.pphosted.com`).
Every form on this site delivers to `info@airdroitech.com`.

- DNS stays hosted at `ns1/ns2.syd6.hostingplatform.net.au`. **Do not delegate
  nameservers to Vercel.**
- Resend sends from a subdomain (`mail.airdroitech.com`), never the apex.
- No agent in this repo edits DNS. `docs/DNS-CUTOVER.md` is a runbook for a
  human to execute.

---

## Stack

| Layer | Choice |
|---|---|
| Framework | Next.js App Router, TypeScript strict, `trailingSlash: true` |
| Styling | Tailwind — brand palette only, semantic CSS vars in `src/styles/globals.css` |
| Content | MDX in-repo. Pages `src/content/pages/`, roles `src/content/roles/` |
| Forms | `/api/contact`, `/api/apply` — Zod, Vercel Blob, Resend, honeypot, rate limit |
| Fonts | `next/font` self-hosted: Archivo (display), IBM Plex Sans (body), IBM Plex Mono |
| Images | `next/image`, AVIF + WebP, explicit dimensions always |
| SEO | Metadata API, generated `sitemap.ts` / `robots.ts` (replaces Yoast) |

There is no CMS and no WordPress dependency. Editing content is a commit.

## Layout

```
src/app/                    routes — names match legacy URLs exactly
src/components/{shell,ui,content,forms,media}
src/content/{pages,roles}   MDX
src/lib/                    brand.ts, schemas.ts, roles.ts, rate-limit.ts
src/styles/globals.css      semantic tokens, light + dark, motion policy
docs/                       BRAND, CONTENT-SKELETON, CLAUDE-DESIGN-PROMPT,
                            DNS-CUTOVER, OPEN-DECISIONS
scripts/brand-check.mjs     CI palette guard
.claude/agents/             governance agents — see below
```

## Performance budget — enforced, not aspirational

| Metric | Legacy | Target |
|---|---|---|
| Homepage transfer | 6,098 KB | **≤ 900 KB** |
| Requests, homepage | 37 | ≤ 25 |
| LCP, mobile 4G | — | ≤ 2.0 s |
| CLS | — | ≤ 0.05 |
| INP | — | ≤ 200 ms |
| Lighthouse mobile, all categories | — | ≥ 90 |
| Webfont families | 3 (1 used) | 2 |

The legacy hero video alone was 4,815 KB and was served to phones. In 2.0 an
AVIF poster is the LCP element; the re-encoded video (target < 1.2 MB) attaches
only above 1024px and never under reduced-motion.

Accessibility floor is **WCAG 2.1 AA**: keyboard reachable throughout, visible
focus on every control, one `h1` per page, labelled fields with inline errors,
44px minimum touch targets, axe clean.

## Content rules

- Mobile-first. Design and verify at **375px** before 1440px. The legacy site's
  failure was being designed at desktop and reflowed down.
- **No placeholder content ships.** The legacy site has live placeholders —
  team members named `MothR` / `FathR` / `STL`, a card with a role but no name,
  headcount counters reading `0` and `1`, a job group called `TBA`. Everything
  marked NEW in `docs/CONTENT-SKELETON.md` is blocked until real content
  arrives. Do not invent figures, names, or job descriptions.
- Privacy page text is **legal copy — ports verbatim**, as real headings, never
  as a collapsed-by-default accordion.
- Copy voice: plain, active, specific. Say what a control does. Legacy grammar
  slips ("Our Engineers have contribute greatly") get fixed, brand phrases
  ("Programming Intelligence", "Be an 'Airdroitechie'", "Quality. Integrity.
  Kindness.") are kept.

## Commands

```bash
npm run dev          # localhost:3000
npm run preflight    # typecheck + lint + brand:check + build — run before every PR
npm run brand:check  # palette guard on its own
```

## Governance agents

Delegate to these rather than doing the work inline. Definitions in
`.claude/agents/`.

| Agent | Use it for |
|---|---|
| `brand-guardian` | Any colour, contrast or logo question. Has veto power. |
| `design-to-code` | Converting an approved Claude Design comp into components. |
| `a11y-auditor` | WCAG 2.1 AA review of a component or page. |
| `perf-budget` | Asset weight, image formats, budget regressions. |
| `content-steward` | MDX copy, placeholder detection, voice. |
| `seo-parity` | URL / metadata parity against the legacy site. |
| `form-security` | Validation, upload safety, PDPA handling. |
| `cutover-guard` | Read-only DNS and launch checks. Never mutates. |

## Current state

Scaffold only. All ten routes exist as stubs; components, MDX content and form
wiring are unbuilt. Visual design is pending — see
`docs/CLAUDE-DESIGN-PROMPT.md`. Nine decisions in `docs/OPEN-DECISIONS.md`
block the content phase.
