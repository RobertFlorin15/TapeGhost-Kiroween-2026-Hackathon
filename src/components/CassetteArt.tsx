/**
 * CassetteArt — decorative cassette illustration for the page header.
 *
 * Purely visual: the SVG is aria-hidden and carries no information that is not
 * also given as text elsewhere on the page. The reels spin only while audio is
 * playing; the global prefers-reduced-motion rule in index.css stops the spin.
 */

export interface CassetteArtProps {
  playing: boolean;
}

/** One tape reel: hub, spokes, and a ring. Rotates around its own center. */
function Reel({ cx }: { cx: number }) {
  return (
    <g className="tg-reel">
      <circle cx={cx} cy={98} r={26} className="tg-reel-ring" />
      <circle cx={cx} cy={98} r={9} className="tg-reel-hub" />
      {[0, 60, 120, 180, 240, 300].map((deg) => (
        <rect
          key={deg}
          x={cx - 2}
          y={98 - 22}
          width={4}
          height={10}
          rx={1}
          className="tg-reel-spoke"
          transform={`rotate(${deg} ${cx} 98)`}
        />
      ))}
    </g>
  );
}

export default function CassetteArt({ playing }: CassetteArtProps) {
  return (
    <svg
      className={`tg-cassette${playing ? ' tg-cassette--playing' : ''}`}
      viewBox="0 0 320 200"
      aria-hidden="true"
      focusable="false"
    >
      {/* Shell */}
      <rect x={6} y={6} width={308} height={188} rx={16} className="tg-cassette-shell" />
      {/* Label strip */}
      <rect x={26} y={22} width={268} height={44} rx={6} className="tg-cassette-label" />
      <text x={145} y={51} textAnchor="middle" className="tg-cassette-title">
        TAPEGHOST · SIDE A
      </text>
      {/* Window between the reels */}
      <rect x={70} y={72} width={180} height={52} rx={26} className="tg-cassette-window" />
      <Reel cx={110} />
      <Reel cx={210} />
      {/* Tape running between the reels */}
      <line x1={110} y1={124} x2={210} y2={124} className="tg-cassette-tape" />
      {/* Bottom trapezoid with the head openings */}
      <path d="M70 194 L88 150 L232 150 L250 194 Z" className="tg-cassette-base" />
      <circle cx={112} cy={174} r={5} className="tg-cassette-hole" />
      <circle cx={208} cy={174} r={5} className="tg-cassette-hole" />
      {/* Small ghost peeking from the label corner */}
      <path
        d="M262 60 q0 -22 16 -22 q16 0 16 22 v16 l-5 -5 l-5 5 l-6 -5 l-5 5 l-6 -5 l-5 5 z"
        className="tg-cassette-ghost"
      />
      <circle cx={273} cy={54} r={2.5} className="tg-cassette-eye" />
      <circle cx={283} cy={54} r={2.5} className="tg-cassette-eye" />
    </svg>
  );
}
