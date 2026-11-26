# Story mode homepage — technical plan

Status: prototype on branch `feat/story-mode-home`. Not merged. Copy not signed
off. Written 2026-11-26, revised 2026-11-27 after the brand, accessibility,
performance and content reviews (section 12).

## 1. Goal

The 3D deck "The Airdroitechie Journey" told the site's story to Saiful: one
person walks a chain of low-poly islands, and each island answers one question.
This plan turns that deck into the homepage itself, so a member of the public
arrives as the player and learns who AirdroiTech is by walking the same path.

The deck spoke to an internal reviewer. The site speaks to a visitor. So the
internal stop ("One job: help us hire" and the three content rules) is removed,
and every line is rewritten in the second person.

## 2. Verdict: is it feasible?

Yes. The deck is already real WebGL (three.js), not a video or a mock-up, so
the scene ports to the site almost line for line. The work is in making it
behave like a website rather than a slide:

| Concern | Answer |
|---|---|
| Framework fit | The scene is one imperative module, loaded with a dynamic `import()` from a client component. No React renderer for three.js is needed. |
| Weight | three.js is the only new dependency. It ships in its own chunks, fetched after first paint. The homepage measures about 376 KB all in, against a 900 KB budget (section 9). |
| Phones | The scene is small. Static geometry is merged into two meshes, so a frame is a few dozen draw calls instead of the deck's several hundred. |
| No WebGL, no JavaScript, reduced motion | Each has a defined fallback (section 6). Every word of the story is in the server HTML in all cases. |
| SEO and URLs | `/` keeps its title, description, canonical and `h1`. No route is added or renamed. |
| Rollback | `NEXT_PUBLIC_FLAG_STORY=0` restores the dial homepage with no code change. |

What it costs: one more approved exception to CLAUDE.md rule 3 (section 7),
about 126 KB of lazy-loaded JavaScript on the homepage only, and copy sign-off (section 8).

## 3. The experience

Seven stops. The visitor is the walking figure.

| # | Stop | Question it answers | Island | Leads to |
|---|---|---|---|---|
| 0 | Start | — | Welcome gate and sign | next stop |
| 1 | Who we are | What does the name mean? | Air, Droi and Tech monuments | next stop |
| 2 | The team | Who would you work with? | Three buildings | `/what-we-do/` |
| 3 | Our work | What would you work on? | Three project pavilions | `/projects/` and the three project pages |
| 4 | Life here | Would you like it here? | Value pillars, Switch screen | `/careers/` |
| 5 | Roles | Is there a role for you? | Two doors | `/careers/open-positions/` |
| 6 | Join | — | Summit gate under the sun | `/careers/open-positions/`, email, `/get-in-touch/` |

Ways to move, all equivalent:

- **Next / Back** buttons (48 px, bottom of the screen, thumb reach on phones).
- **Arrow keys**, plus Home and End.
- **Tap or click an island** to walk to it.
- **Swipe** left or right on the scene.
- **The trail** in the top bar (desktop) or the **Map** sheet (phone) jumps to any stop.
- **Play** walks the whole path on its own, about seven seconds a stop, until the visitor touches anything or starts reading.

A visitor who does not want the story has **Map**, which also lists every page
of the site as plain links.

## 4. Architecture

```
src/app/page.tsx                         server; reads the flag, renders HomeShell
src/lib/flags.ts                         FLAGS.story
src/components/story/HomeShell.tsx       client; loads only the shell the flag picks
src/components/story/story.ts            the seven stops: copy and links. Server-safe.
src/components/story/StoryShell.tsx      client; state, top bar, caption, controls, keys
src/components/story/StoryStage.tsx      client; canvas host, lazy-loads the world, pointer input
src/components/story/StoryPoster.tsx     server-safe inline SVG of the island chain
src/components/story/StoryMap.tsx        client; the Map sheet (<dialog>)
src/components/story/world/createWorld.ts  renderer, camera, loop, picking. Loaded on demand.
src/components/story/world/scenery.ts    the islands and what stands on each
src/components/story/world/build.ts      low-poly helpers, the colour table and the merge step
src/styles/globals.css                   .story-* rules
```

Data flow: `StoryShell` owns one integer, the current stop. It renders all
seven stops into the caption (inactive ones carry `hidden`), and passes the
index to `StoryStage`. `StoryStage` calls `world.goTo(index)`. The world owns
the walk, the camera flight and the ambient motion, and calls back when the
figure arrives. Nothing in React re-renders per frame.

The world has no knowledge of React and React has no knowledge of three.js, so
either side can be replaced. Only the three files under `world/` import
three.js. If the scene is later rebuilt from a Blender export, only
`scenery.ts` changes.

### Why not React Three Fiber

The deck is already imperative, the scene is a fixed diorama rather than a
tree of interactive components, and R3F plus its helpers would roughly add a
third again to the chunk. Plain three.js in one module is the smaller choice.

### Changes from the deck's scene

- three.js r128 from a CDN becomes the pinned npm package, bundled and
  self-hosted. No third-party request.
- Every colour is a brand token. The deck's off-palette sky, grass and skin
  tones are replaced; the figure is stylised rather than skin-toned. The deck's
  lime sun is pale by day and teal-100 at dusk: lime is not spent on decoration
  (brand-guardian ruling, 2026-11-27).
- Static meshes are merged by vertex colour into two meshes (one that casts
  shadows, one that does not). The 70 separate leaf meshes of the ending become
  one instanced mesh.
- Dark theme: the same world at dusk. Sky, fog and light levels change; the
  island colours do not.
- Five project pavilions become three. Mini BMS and Services have no approved
  public copy and no page.

## 5. Responsiveness

Designed at 375 px first.

| Width | Layout |
|---|---|
| Below 1024 px | Column: top bar, scene, caption, controls. The scene takes the space the caption leaves, never less than 34% of the height. The caption scrolls inside itself if a stop's copy is long. The camera reframes to the canvas's own aspect ratio. Tags over the scene step over one another instead of colliding. |
| 1024 px and up | The scene fills the screen. The caption sits bottom-left over it and the camera shifts the island right so the two never overlap. The trail is in the top bar. |
| Landscape phone, short screens | Below 480 px of height the scene and caption sit side by side. |
| Narrower than 560 px and shorter than 420 px (400% zoom) | The page stops being one fixed screen and scrolls, so no control is clipped out of reach. |

The canvas is sized by a `ResizeObserver` on its own box, not the window, so
rotation, the mobile URL bar and split-screen all reframe correctly. Pixel
density is capped at 2.

## 6. Fallbacks

| Situation | What the visitor gets |
|---|---|
| No JavaScript | A plain scrolling page: all seven stops with their links, the island illustration, then a list of every page. A `<noscript>` style block un-hides the stops and removes the controls that need script. |
| JavaScript, WebGL unavailable | The same single-screen layout with the SVG illustration in place of the canvas. Every control still works. |
| WebGL context lost (phones do this to backgrounded tabs) | The illustration while the context is away; the scene resumes when the browser restores it. |
| Reduced motion | The 3D scene as stills: the camera cuts, the figure does not walk, nothing drifts or spins, Play is not offered. One frame is drawn per change. |
| Slow device | The scene steps down by itself: full, then 1x density with no shadows, then stills. |
| Tab hidden, or canvas off screen | The loop stops. |
| While three.js loads | The SVG illustration, already in the server HTML. The canvas replaces it on its first frame. |

## 7. Rule 3: the exception this needs

CLAUDE.md rule 3 allows only 200 ms opacity-and-translate reveals. A walking
figure and a flying camera are outside that, as the dial, the carousels and the
product scenes were. The branch adds a **proposed** exception to CLAUDE.md with
these safeguards. Merging the pull request is the approval.

- Every stop's heading, copy and links are in the server HTML.
- No resting state is invisible: before the canvas draws, the illustration is
  already there.
- Nothing plays on a timer unless the visitor presses Play. Play stops on any
  input, when focus enters the caption, when the tab is hidden and at the last
  stop, and is not offered under reduced motion.
- No scroll-jacking. The wheel and vertical touch are never captured.
- Every stop is reachable by keyboard and by a 44 px or larger control.
- Reduced motion gets stills. A slow device steps down to stills.
- Homepage only.

## 8. Copy: what is grounded and what needs sign-off

The first draft took the deck's lines and rewrote them for a visitor. The
content review found that several deck lines say more than the site can prove,
and one contradicts a role file. So the body copy now uses sentences the site
already publishes, and the deck's stronger lines are held back until cleared.
Restoring one is a one-line edit in `src/components/story/story.ts`.

Sources: "deck" is the artifact "The Airdroitechie Journey"; "proposal" is the
slide deck "AirdroiTech Website — Content & Name Proposal" (19 November 2026).
Neither is in this repository.

### What the page says now

| Stop | Line | Source | Status |
|---|---|---|---|
| Start | "Programming Intelligence" | Current homepage `h1` | Live |
| Start | "software and product development for smart home technologies, business solutions and artificial intelligence" | `HERO_DECK`, `src/components/rooms/panes/copy.ts` | Live |
| Who we are | Air, Droi, Tech, and the title "What our name means to us" | Proposal, name slide | Needs Saiful's final wording |
| The team | Engineering: software and electronics engineers | `careers-copy.ts` | Live |
| The team | Shared Services: back office for Polyaire's finance and sales | `careers-copy.ts` | Live |
| The team | AirMate supports the customers who use the products | Anniversary dialog | Needs sign-off |
| The team | Grouping the company as these three teams | Proposal, pages slide | Needs sign-off |
| Our work | The three product descriptors | `PRODUCTS`, `src/lib/site.ts` | Live |
| Our work | "Polyaire is Australia's largest air-conditioning wholesale network" | `Footer.tsx` | Live |
| Our work | "that our teams work on", and the title "What would you work on?" | Proposal, rule 1 | Needs a ruling (below) |
| Life here | "Quality. Integrity. Kindness." | Brand phrase, `careers-copy.ts` | Live |
| Life here | Interns get real-life work experience; the Switch Championship, hosted by AirdroiTech | `careers-copy.ts` | Live |
| Roles | "Roles across Engineering and Shared Services, with how to apply" | Open positions page description | Live |
| Join | "To apply, or to check a role is still available, email your CV … with the role in the subject line" | Open positions page | Live |

### Decisions needed

1. **"Work on" against "no 'our team' framing".** The proposal's first rule,
   from the 30 September sync-up, is that the site says how our teams work on
   Polyaire's products. A comment in `panes/copy.ts` records an earlier
   direction (24 September) that the site never says AirdroiTech builds or
   maintains them. Stop 3's title and first sentence depend on which holds.
2. **The name wording.** Air, Droi, Tech as written, or edited.
3. **Whether roles are open** (`docs/OPEN-DECISIONS.md` #4). The story never
   says they are, and never counts them.

### Deck lines held back

| Deck line | Why |
|---|---|
| "Software, devices and the people behind them" | "devices" has no source on the site |
| "Three teams in one office in Shah Alam" | One role file places a team in Kuala Lumpur |
| "AirMate looks after customers in Australia" | No source names the country |
| "Shared Services keeps the numbers and stock right" | A quality claim, not a description |
| "Real projects from the first week" | No source |
| "AI as an everyday tool with people in charge" | No source |
| "One form, one CV" | The site takes applications by email; there is no form |
| "Every role reads the same way" | Not yet true of the role files |
| Mini BMS and Services | No approved public copy, no page |
| The lime sun | Lime is not spent on decoration (section 12) |

## 9. Performance

Budget from CLAUDE.md: homepage transfer 900 KB or less, 25 requests or fewer,
LCP 2.0 s, CLS 0.05.

- The LCP element is the caption heading, which is text in the server HTML.
  The canvas is not an LCP candidate and cannot delay it.
- The layout is final before first paint. The canvas and the illustration
  share one box, so swapping them moves nothing.
- three.js is fetched after hydration and never blocks interaction with the
  caption or controls.

Measured on the production build of this branch (`next build`, `next start`,
gzip, 375 px viewport, 2026-11-27):

| Metric | Budget | Measured |
|---|---|---|
| Homepage requests | 25 or fewer | 21 |
| Homepage transfer, everything including three.js | 900 KB or less | about 376 KB |
| of which three.js, in two lazy chunks | — | about 126 KB (about 107 KB with brotli, as Vercel serves it) |
| of which fonts | — | 93 KB |
| First-load JavaScript for `/` (before three.js) | — | 108 KB, down from 138 KB before the shells were split |
| CLS | 0.05 or less | 0 |
| LCP element | — | the caption text (server HTML) |

three.js does not reach any other route, and its named imports do tree-shake:
what is left is the renderer and its shaders, which is the floor.

The dial console is no longer sent when story mode is on. `HomeShell` loads
each shell as its own chunk (story 7 KB, dial 15 KB, gzip).

Not measured: frame rate, LCP time and INP on real phones, and Lighthouse. The
browser pane used for checking throttles animation to about two frames a
second, so its timings mean nothing. Both are needed before merge.

Known and not yet done: the scene is built in one go when the chunk arrives
(several hundred small shapes, then merged). It was not profiled. If it shows
as a long task on a mid-range phone, build it an island at a time.

## 10. Risks

| Risk | Mitigation |
|---|---|
| A visitor wants a normal website | Map lists every page. Every stop links to its page. The pages themselves are unchanged. |
| Copy goes live before sign-off | The branch is not merged. Section 8 lists each line. The flag turns the story off. |
| three.js upgrades change the look | The version is pinned exactly. |
| Battery drain on phones | 20 frames a second on phones when nothing is walking, shadow map redrawn only while something travels, stop when hidden, step down when slow. |
| The fifth-year dialog covers the start | Unchanged behaviour, flag-gated and temporary. Worth switching off before this ships. |
| The flag is read at build time | Turning story mode off needs a redeploy, which Vercel does on any environment change that triggers one. It is not a runtime switch. |

## 11. Phases

1. **This branch.** Scene port, story shell, fallbacks, public copy draft, flag.
2. **Review.** Saiful on the three decisions in section 8; Nina on
   confidentiality; Lighthouse, a real mid-range phone and a screen reader on
   the build.
3. **Polish, if wanted.** Hold-to-walk free movement, sound off by default,
   Mini BMS and Services islands once their copy is cleared, authored models in
   place of code-built ones.
4. **Merge.** Record the exception as approved, turn the anniversary dialog off.

## 12. Review findings, and what was done

The four governance agents reviewed the first build on 2026-11-27.

**Brand (pass with changes).** Every colour is an approved token and there is
no fifth hue; the stylised figure is accepted. Applied: the sun is no longer
lime, because lime is for the one action that matters and not for decoration
(pale by day, teal-100 at dusk); the filled buttons hover to teal-700 in both
themes, because the shared hover token is a light teal in dark and white text
on it is 2.9:1; unselected trail dots and control outlines use a token that
clears 3:1. Noted and outside this change: the site's existing `Button` has
the same dark-theme hover contrast fault.

**Accessibility (two blockers, both fixed).** At 400% zoom the fixed screen
clipped the controls: the page now scrolls at that size. Pressing "Start the
journey" or stepping back to the start dropped keyboard focus: focus now moves
to Next, and Back uses `aria-disabled`. Also applied: a short status line
announces each stop in place of a live region on the whole caption; one `h1`
stays in the accessibility tree at every stop; the top bar, main and legal
line are real `header`, `main` and `footer` landmarks; Back's accessible name
matches its label; the caption can be scrolled from the keyboard; without
JavaScript the pages are listed and no dead control is left. Not done: a live
pass with VoiceOver and NVDA.

**Performance (within budget, no blocker).** Applied: the idle loop is slower
and time-based; the shadow map is redrawn only while something travels; tags
are written only when they can have moved, measured in one pass; shaders are
compiled before the first frame; the merge step fills typed arrays directly;
the unused shell is no longer shipped. Not done: building the scene an island
at a time (above).

**Content.** See section 8. The copy was rewritten onto published sentences,
three stops are marked as needing sign-off, and the deck's unsupported lines
are listed rather than shipped.
