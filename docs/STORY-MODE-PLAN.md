# Story mode homepage — technical plan

Status: prototype on branch `feat/story-mode-home`. Not merged. Copy not signed
off. Written 2026-11-26, revised 2026-11-27 after the brand, accessibility,
performance and content reviews (section 12), and on 2026-12-01 when the
buttons were replaced by scroll navigation (section 3).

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

### Scrolling is the control

Scrolling the page moves the figure: down to walk on, up to walk back. On a
phone that is a thumb on the page; on a desktop the wheel, the trackpad, the
keyboard or the scrollbar. The figure keeps a walking pace and runs to catch up
(section 14).

There is no caption card (section 14). The scene fills the screen; each stop's
heading floats over the sky, and the rest of its story is on labels pinned to
the island's objects.

This is scroll-driven, not scroll-jacked. Nothing listens for the wheel or a
touch, nothing prevents one, and nothing snaps the page. The code only reads
how far the page has scrolled. It is the same pattern as the approved product
scenes (`ScrollStage`, `ProductHero`).

Shortcuts:

- **The trail** in the top bar (desktop) or the **Map** sheet (phone) goes to any stop.
- **Tap or click an island** to walk to it.
- **Start the journey** on the first stop.
- **Doors** walk the visitor into their page.

The trail, the map and "Start the journey" are plain links to the stops'
anchors, so they work from the keyboard and without script. The map also lists
every page of the site.

## 4. Architecture

```
src/app/page.tsx                         server; reads the flag, renders HomeShell
src/lib/flags.ts                         FLAGS.story
src/components/story/HomeShell.tsx       client; loads only the shell the flag picks
src/components/story/story.ts            the seven stops: copy and links. Server-safe.
src/components/story/StoryShell.tsx      client; scroll, top bar, headings, labels and bubbles, walk-ins
src/components/story/StoryStage.tsx      client; canvas host, lazy-loads the world, pointer input
src/components/story/StoryPoster.tsx     server-safe inline SVG of the island chain
src/components/story/StoryMap.tsx        client; the Map sheet (<dialog>)
src/components/story/world/createWorld.ts  renderer, camera, loop, picking. Loaded on demand.
src/components/story/world/scenery.ts    the islands and what stands on each
src/components/story/world/build.ts      low-poly helpers, the colour table and the merge step
src/styles/globals.css                   .story-* rules
```

Data flow: `StoryShell` renders the seven stops as sections in document flow.
A passive scroll listener, at most once a frame, turns `scrollY` into a place
along the path (2.5 is half-way across the third bridge) and hands it to the
scene through `StoryStage`: `world.setProgress(2.5)`. The world moves the
figure and the camera to match, a little behind the scroll so that the steps
of a wheel become a walk. React re-renders only when the nearest stop changes,
to move the trail's marker.

`StoryShell` also measures what each stop's heading covers and tells the
scene, so each island is framed in the part of the canvas the heading leaves
free, and hands the scene the labels to pin over objects.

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
| Below 1024 px | The scene fills the screen under the bar. The heading is centred over the sky; labels sit on the objects and step over one another where they would collide. Bubbles open away from the screen's edges. |
| 1024 px and up | The same, with a larger heading, and the trail in the top bar. |
| Landscape phone, short screens | A smaller heading, so the island keeps most of the height. |
| 400% zoom (320 by 256) | Nothing pinned: a plain long page, every sentence visible. |

One screen is measured in `svh`, so the path does not stretch as a phone's
address bar slides away. The canvas is sized by a `ResizeObserver` on its own
box, not the window. Pixel density is capped at 2.

## 6. Fallbacks

| Situation | What the visitor gets |
|---|---|
| No JavaScript | A plain long page: all seven stops with their links, in flow, over the island illustration, then a list of every page. Nothing has to be un-hidden, because nothing is hidden. The map button and theme switch, which need script, are removed. |
| JavaScript, WebGL unavailable | The same single-screen layout with the SVG illustration in place of the canvas. Every control still works. |
| WebGL context lost (phones do this to backgrounded tabs) | The illustration while the context is away; the scene resumes when the browser restores it. |
| Reduced motion | The 3D scene as stills: the figure stands on the nearest island, the camera cuts when that changes, nothing drifts or spins. Links to stops jump instead of gliding. One frame is drawn per change. |
| Slow device | The scene steps down by itself: full, then 1x density with no shadows, then stills. |
| Tab hidden, or canvas off screen | The loop stops. |
| While three.js loads | The SVG illustration, already in the server HTML. The canvas replaces it on its first frame. |

## 7. Rule 3: the exception this needs

CLAUDE.md rule 3 allows only 200 ms opacity-and-translate reveals. A walking
figure and a flying camera are outside that, as the dial, the carousels and the
product scenes were. The branch adds a **proposed** exception to CLAUDE.md with
these safeguards. Merging the pull request is the approval.

- Every stop's heading, copy and links are in the server HTML, in document
  flow and visible at rest. Nothing is hidden waiting for script.
- The scroll is the browser's own. Nothing listens for the wheel or a touch,
  prevents one, or snaps the page. Motion happens only while the visitor
  scrolls, and stops when they stop.
- Nothing plays on a timer. There is no autoplay.
- Before the canvas draws, the illustration is already there.
- Every stop is reachable by keyboard, by scrolling or by its link.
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

- The LCP element is the first stop's heading or line, which is text in the server HTML.
  The canvas is not an LCP candidate and cannot delay it.
- The layout is final before first paint. The canvas and the illustration
  share one box, so swapping them moves nothing.
- three.js is fetched after hydration and never blocks interaction with the
  headings or labels.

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
| LCP element | — | the first stop's text (server HTML) |

three.js does not reach any other route, and its named imports do tree-shake:
what is left is the renderer and its shaders, which is the floor.

The dial console is no longer sent when story mode is on. `HomeShell` loads
each shell as its own chunk (story 7 KB, dial 15 KB, gzip).

Measured again on 2026-12-01 with the product models in (production build,
1024 px window): 21 requests and about 382 KB at load, unchanged, because the
two screen images are not fetched at load. Walking to within a stop of the
Work island fetches them: 2 more requests and about 118 KB (61 KB and 57 KB on
disk), so 23 requests and about 500 KB.

Found in the same check, and not fixed: once the page is pinned, Next.js
prefetches the pages the labels link to, about 15 small requests and 47 KB
after load. The 21 above does not count them. With them the homepage makes
about 38 requests, over the budget of 25, at about 550 KB, under the budget of
900 KB. The links were there before the models; turning prefetch off on the
story's links would bring the count back to 23.

Not measured: frame rate, LCP time and INP on real phones, and Lighthouse. The
browser pane used for checking throttles animation to about two frames a
second, so its timings mean nothing. Both are needed before merge.

Known and not yet done: the scene is built in one go when the chunk arrives
(several hundred small shapes, then merged). It was not profiled. If it shows
as a long task on a mid-range phone, build it an island at a time.

## 10. Risks

| Risk | Mitigation |
|---|---|
| A visitor wants a normal website | It scrolls like one. Map lists every page. Every stop links to its page. The pages themselves are unchanged. |
| Seven screens is a long scroll | The trail and the map jump to any stop. The length is the story; cut a stop to shorten it. |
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

## 13. Scroll navigation (2026-12-01)

Asked for after the first demo: remove Next, Back and Play, and let scrolling
move the figure, the same on a phone.

What changed:

- The page became seven scrolling sections over a pinned scene (section 3).
- The world lost its step-by-step walk and flight. It now takes a position
  along the path and follows it, so the figure walks forwards or backwards at
  the speed of the scroll.
- Captions stack at the foot of the screen. The first attempt let each caption
  scroll away up the screen, and on a phone that hid the walk behind it.
- Play is gone, and with it the only timed motion on the page.
- The longest caption was cut to one sentence and the "Back to the start" link
  removed, because on a phone every caption takes the height of the tallest.

The accessibility agent reviewed this version. One blocker, fixed: a stacked
section is a fixed screen high, so a caption that grew after it was measured
(web fonts landing, or a visitor's own text-spacing styles) could be pinned
with its top out of reach. Every caption is now watched, and a change measures
again: the shared height follows, or stacking is dropped if it no longer fits.
Also applied from that review:

- A link to a stop (trail, map, "Start the journey") moves keyboard focus to
  that stop's heading, so the next Tab carries on from there.
- Focus landing on a link in a caption that is stacked under another brings its
  stop into place. This no longer depends on `:focus-visible`, which screen
  readers do not set reliably; only a pointer press is ignored.
- Where captions do not stack, the browser's own scroll to a focused link is
  left alone, and links keep clear of the bar.
- At 400% zoom the bar scrolls away with the page instead of covering a quarter
  of the window.
- Trail links are named with their stop's title, and lists keep their list role
  in Safari.
- A jump of more than two stops is a cut, not a glide through everything
  between.

Scroll-linked motion that only happens while the visitor scrolls, and is stills
under reduced motion, was judged acceptable. Suggested and not done: a visible
"reduce motion" switch for visitors who have not set it in their system.

Checked in the browser at 375 by 812, 375 by 667, 320 by 256, 740 by 360 and
1440 by 900: scrolling to and between stops, the trail, the map, an island tap,
focus moving to a stop's heading, focus bringing a covered stop into place,
captions growing and shrinking after load, the end of the page, and reduced
motion. Not checked: a real touch device, where scroll momentum and the address
bar behave differently from an emulated one; a screen reader; Lighthouse.

## 14. Interactive scene, no caption card (2026-12-01)

Asked for after the scroll demo: remove the caption card, make the scene itself
the interface, slow the walk when scrolling fast, and let a door walk the visitor
into its page.

What the visitor sees now:

- The scene fills the screen under the bar. Each stop's heading, and on some
  stops one short line, float over the sky. No box.
- Labels are pinned to objects: Air, Droi and Tech; the three buildings; the
  three pavilions; the pillars and the Switch screen; the doors; the gate and
  the sign. Hover, focus or tap one and a bubble opens with its sentence and,
  where there is one, a link. The object gets a pale ring; on the name island,
  the monument swells.
- Doors, the gate, and the links in the bubbles walk in: the figure crosses to
  the object and goes in, the camera follows, the screen fades, and the page
  opens. About 1.2 seconds. Back returns to the same island.

| Object | Opens | Walks into |
|---|---|---|
| Air, Droi, Tech | The meaning | — |
| Engineering, AirMate, Shared Services | What the team does | `/what-we-do/` |
| PolyPlan, AirTouch, AirTouch Beam pavilions | The product's descriptor | its project page |
| Values pillars, Switch screen | The values; the championship | `/careers/` |
| Two doors | — (the label is the link) | `/careers/open-positions/` |
| Summit gate | — (the label is the link) | `/careers/open-positions/` |
| Summit sign | How to get in touch | email, or `/get-in-touch/` |

The walk. The figure now has a pace: it walks at about 1.7 seconds a bridge,
and runs, leaning in, when the page has been scrolled more than a stop ahead.
A fling down most of the page is a cut rather than a long run. Before, it
followed the scroll at any speed, which is what looked wrong when scrolling
fast.

How the rules are kept. Every word is still in the server HTML. Until the page
has hydrated, without JavaScript, and at 400% zoom it is a plain long page with
every sentence visible. Once ready, bubbles are content behind a hover, focus or
tap, which is what was asked for; the sentence is also the label's accessible
description, so a screen reader reads it with the label. The labels are moved
with transforms only, so nothing on the page shifts when they land. Under
reduced motion there is no walk-in: a door opens its page at once.

The accessibility agent reviewed this version. Applied from it:

- Bubbles are disclosures: a hover previews one, but focus alone does not open
  it; Enter, Space or a tap does, and Escape puts away either. Leaving a label
  by keyboard closes its bubble.
- A shut bubble is clipped, not hidden, so its sentence stays in the page and a
  screen reader reads it after its label in browse mode. Its links are hidden
  until it opens.
- A label whose object is out of view is clipped rather than hidden, so it can
  still take focus, which brings its stop into place. Headings reached by a
  screen reader do the same.
- During a walk in, focus rests on the page and a status line says what is
  opening; if the next page does not arrive in four seconds, this one comes
  back. Under reduced motion the page opens at once.
- Any window where a stop's heading would leave its island less than 160 px
  falls back to the plain page, not only 400% zoom.
- Bubbles are placed by their measured width, so none crosses the screen's
  edge.
- Without JavaScript, labels are plain text, not buttons that do nothing.
- The heading sits on a wash of the ground colour that fades into the sky, so
  its contrast does not depend on what cloud is behind it.

Checked in the browser at 1440 by 900 and 375 by 812: hover and tap bubbles on
the name, team, work and roles islands; walking in through a building to
`/what-we-do/` and through a door to `/careers/open-positions/`; Back to the
island; reduced motion going straight to a project page; Tab from the start
link through the labels, each stop coming into place; the plain page at 320 by
256; keyboard open and Escape on a label; a bubble near the edge at 375 px
staying on screen; a walk in started from the keyboard moving focus and
announcing; 375 by 560 and 375 by 667 staying pinned. Not checked: a real
phone, a screen reader, Lighthouse.

## 15. Objects you can press, a locked page, and every phone (2026-12-02)

Asked for after the interactive demo.

**Hover only, one bubble.** Before, a hover previewed a bubble and a click
pinned one, so two could show at once and overlap. Now one bubble shows at a
time: for whatever the pointer is over, or the keyboard has focus on, or a
finger has tapped. Moving off closes it. A mouse click pins nothing.

**The objects are the controls.** The scene tests the pointer against each
object's outline, so the monument, building, pavilion or door itself can be
pointed at and pressed, not only its label. Pressing one that leads somewhere
walks the figure in. A door swings open on its hinge first. On a phone there is
no hover, so the first tap on an object shows its sentence and the second
walks in; a door, which has nothing to read first, opens on the first tap.
The labels stay: they are the real links and buttons that the keyboard and a
screen reader use.

**Back walks out.** The page remembers, for the session, which object was
walked into. Coming Back starts on that island with the camera at the door,
and the figure steps out as the camera pulls back and the door closes.
Arriving on the homepage any other way starts as normal.

**The page is locked.** On a phone the page could be dragged up and down, and
at some sizes it fell back to a long scrolling page. Now, once ready, the
story is a fixed full-screen box that scrolls inside itself. The document
cannot scroll, bounce or pull to refresh, and the browser's bars stay put, so
a swipe only ever walks the figure. It is still native scrolling on an
ordinary box: nothing listens for the wheel or a touch. Because the document
no longer scrolls, the keyboard's scroll keys (Space, Page Up and Down, Home,
End, the arrows) are passed to the box.

**Every phone.** One screen is measured from the box itself, not from a
viewport unit. The heading shrinks in three steps by screen height. A phone on
its side gets the heading as a column down the left with the island beside it.
Checked pinned and locked, with no sideways overflow, at 320 by 460, 360 by
640, 375 by 667, 375 by 812, 390 by 844, 430 by 932, 768 by 1024, and on its
side at 568 by 320, 667 by 375 and 844 by 390. Only a window too small to hold
a stop at all (400% zoom) still gets the plain long page.

**The three product models are built (approved 2026-12-01, "real screens").**
The Work island now holds a laptop running PolyPlan, the AirTouch console on a
wall panel and the Beam unit, in place of the drafting table, the house and
the puck. Pressing one walks the figure up to it, the camera closes in on the
product, and its page opens; the figure stays in view beside it, since there
is no door to go through. Back walks out the same way.

- The laptop's and the console's screens are two product screenshots,
  `public/story/polyplan-screen.jpg` and `public/story/airtouch-screen.jpg`,
  cropped from images the Projects page already ships. They are the scene's
  only textures. The brand agent allowed them as an owner-approved exception
  (recorded in `docs/BRAND.md`): shown unlit and untinted, on this island
  only, and no colour from them becomes a token.
- The Beam's light and the console's status light are teal-300. The approved
  preview showed them blue; the brand agent vetoed blue as a colour in code,
  and nothing was added to the brand check. The owner was asked and chose to
  keep teal (2026-12-01). Blue stays out.
- The two images are fetched only when the figure is within a stop of the
  Work island, so a visitor who never walks that far does not pay for them.
  Until an image arrives its screen is a plain pale panel.
- A link to a stop (`/#stop-work`) now lands on that stop. The stops' ids move
  from the scenes to the scroll track once the page is pinned, because the
  browser was scrolling a pinned scene into view and leaving the walk at the
  start.

The accessibility agent reviewed this version. Applied: the page no longer
takes focus on load (the skip link stays first); Escape from a link inside a
bubble returns focus to its label; a tap on a label goes at once, and the
two-tap rule applies only to the object in the scene; the fit check covers the
landscape column; a walk in that leads nowhere gives focus back; the hover
grace is longer; an off-screen label shows itself when focused; the footer
stays in the page on a phone; hints no longer say "hover" or "click"; after a
walk out, focus goes to the stop's heading and a status line says where the
visitor is. Not done: following a screen reader's reading cursor between stops.

Not checked: a real phone (the address bar, momentum and the notch), a screen
reader, Lighthouse.
