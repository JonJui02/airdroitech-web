/**
 * The island chain as a flat illustration.
 *
 * Server-safe, and in the served HTML on purpose. It is what the stage shows:
 * - before the 3D scene has loaded (so the stage is never empty),
 * - for good, where WebGL is unavailable or the context is lost,
 * - and without JavaScript.
 *
 * Decorative: the caption beside it carries the story. Colours come from the
 * `.sp-*` rules in globals.css, which follow the theme.
 */

const COUNT = 7;

/** Island centres, left to right. The last stands higher: the summit. */
const SPOTS: readonly (readonly [number, number])[] = Array.from({ length: COUNT }, (_, i) => {
  const x = 66 + i * 98;
  const y = i === COUNT - 1 ? 138 : i % 2 === 0 ? 196 : 172;
  return [x, y] as const;
});

function spot(i: number): readonly [number, number] {
  return SPOTS[Math.max(0, Math.min(COUNT - 1, i))] ?? [0, 0];
}

export function StoryPoster({ at }: { at: number }) {
  const [hx, hy] = spot(at);

  return (
    <svg
      className="story-poster"
      viewBox="0 0 720 300"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
    >
      <circle className="sp-sun" cx="662" cy="54" r="30" />

      {/* Bridges first, so the islands sit on top of their ends. */}
      {SPOTS.slice(0, -1).map(([x, y], i) => {
        const [nx, ny] = spot(i + 1);
        return <line key={`b${i}`} className="sp-bridge" x1={x + 30} y1={y + 2} x2={nx - 30} y2={ny + 2} />;
      })}

      {SPOTS.map(([x, y], i) => (
        <g key={i} transform={`translate(${x} ${y})`}>
          <polygon className="sp-rock" points="-30,22 30,22 0,64" />
          <polygon className="sp-soil" points="-40,0 40,0 30,22 -30,22" />
          <polygon className={i === at ? 'sp-grass sp-here' : 'sp-grass'} points="-40,0 -24,-11 24,-11 40,0 24,11 -24,11" />
          <polygon className="sp-tree" points="-22,-8 -15,-34 -8,-8" />
          <polygon className="sp-tree sp-tree-2" points="12,-10 19,-30 26,-10" />
        </g>
      ))}

      {/* The visitor's figure, on the current island. */}
      <g className="sp-hero" transform={`translate(${hx} ${hy})`}>
        <rect x="-4" y="-22" width="8" height="18" />
        <circle cx="0" cy="-27" r="5" />
      </g>
    </svg>
  );
}
