import './lab.css';
import { type PointerEvent, useEffect, useRef, useState } from 'react';
import { signedArea } from '../engine/geom/poly.ts';
import { side } from '../engine/geom/line.ts';
import { add, dist, lerp, perp, scale, sub } from '../engine/geom/vec.ts';
import {
  HAND_SHEET,
  handCarry,
  type HandFold,
  handFold,
  handPlace,
  handRest,
} from '../engine/handFold.ts';
import type { Vec2 } from '../engine/types.ts';
import { LAB_HAND as N } from './numbers.ts';

/** The sheet as it is: which corner is taken, where it is, how far the flap is lifted (0 to 1). */
interface Sheet {
  corner: number;
  place: Vec2;
  lift: number;
  /** The creases pressed so far, on the open sheet. */
  kept: [Vec2, Vec2][];
}

/** What moves without the hand: the way to rest, and the flap lifting or lying down. */
interface Motion {
  at: number;
  from: Vec2;
  to: Vec2;
  ms: number;
  lift: number;
}

const WORDS = {
  open: 'Take a corner of the paper and fold it over.',
  holds: 'Let go, and the paper rests there.',
  folded: 'Take the folded corner to fold it elsewhere, or bring it back to open the sheet.',
} as const;

const OPEN: Sheet = { corner: 2, place: HAND_SHEET[2]!, lift: 0, kept: [] };
const isOpen = (s: Sheet): boolean => dist(s.place, HAND_SHEET[s.corner]!) < 1e-6;
const smooth = (t: number): number => t * t * (3 - 2 * t);
const mix = ([a, b]: readonly [number, number], t: number): number => (a + (b - a) * t) * N.unit;

/** Drawing units: the sheet's y runs up, the drawing's down. */
const X = (p: Vec2): string => (p[0] * N.unit).toFixed(2);
const Y = (p: Vec2): string => ((1 - p[1]) * N.unit).toFixed(2);
const points = (poly: readonly Vec2[]): string => poly.map((p) => `${X(p)},${Y(p)}`).join(' ');

/** Inside a convex counter-clockwise outline. */
const inside = (poly: readonly Vec2[], p: Vec2): boolean =>
  poly.length > 2 &&
  signedArea(poly) > 0 &&
  poly.every((a, i) => side({ p: a, d: sub(poly[(i + 1) % poly.length]!, a) }, p) >= 0);

/** The corner a press here takes, or null: any near one of an open sheet, else the flap's own. */
function taken(s: Sheet, p: Vec2): number | null {
  if (!isOpen(s)) {
    const near = dist(p, s.place) <= N.grab / 2;
    return near || inside(handFold(s.corner, s.place).flap, p) ? s.corner : null;
  }
  const ds = HAND_SHEET.map((c) => dist(c, p));
  const best = ds.indexOf(Math.min(...ds));
  return ds[best]! <= N.grab ? best : null;
}

/** The crease's two ends on the sheet: the corners both parts share. */
function creaseEnds({ still, crease }: HandFold): [Vec2, Vec2] | null {
  if (!crease) return null;
  const on = still.filter((p) => Math.abs(side(crease, p)) < 1e-6);
  return on.length === 2 ? [on[0]!, on[1]!] : null;
}

const same = (a: [Vec2, Vec2], b: [Vec2, Vec2]): boolean =>
  Math.min(dist(a[0], b[0]) + dist(a[1], b[1]), dist(a[0], b[1]) + dist(a[1], b[0])) < 1e-3;

/** The sheet at rest keeps the crease it lies on. */
function pressed(s: Sheet): Sheet {
  const ends = creaseEnds(handFold(s.corner, s.place));
  return ends && !s.kept.some((k) => same(k, ends)) ? { ...s, kept: [...s.kept, ends] } : s;
}

function Lines({
  lines,
  look,
}: {
  lines: [Vec2, Vec2][];
  look: { ink: string; width: number; opacity: number };
}) {
  return (
    <g stroke={look.ink} strokeWidth={look.width * N.unit} opacity={look.opacity}>
      {lines.map(([a, b]) => (
        <line key={`${X(a)} ${Y(a)} ${X(b)} ${Y(b)}`} x1={X(a)} y1={Y(a)} x2={X(b)} y2={Y(b)} />
      ))}
    </g>
  );
}

function Paper({ sheet, held }: { sheet: Sheet; held: boolean }) {
  const fold = handFold(sheet.corner, sheet.place);
  const ends = creaseEnds(fold);
  const outline = {
    stroke: N.edge.ink,
    strokeOpacity: N.edge.opacity,
    strokeWidth: N.edge.width * N.unit,
    strokeLinejoin: 'round',
  } as const;
  const kept = sheet.kept.map(([a, b]) => handCarry(fold, a, b));
  const { crease } = fold;
  const bendEnd = crease
    ? add(crease.p, scale(perp(crease.d), mix(N.bend.width, sheet.lift) / N.unit))
    : null;
  return (
    <>
      <defs>
        <filter id="hand-shadow" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow
            dx="0"
            dy={mix(N.shadow.fall, sheet.lift)}
            stdDeviation={mix(N.shadow.blur, sheet.lift)}
            floodColor={N.shadow.ink}
            floodOpacity={N.shadow.opacity}
          />
        </filter>
        {crease && bendEnd ? (
          <linearGradient
            id="hand-bend"
            gradientUnits="userSpaceOnUse"
            x1={X(crease.p)}
            y1={Y(crease.p)}
            x2={X(bendEnd)}
            y2={Y(bendEnd)}
          >
            <stop offset="0" stopColor={N.shadow.ink} stopOpacity={N.bend.shade} />
            <stop offset="1" stopColor={N.shadow.ink} stopOpacity="0" />
          </linearGradient>
        ) : null}
      </defs>
      <polygon points={points(fold.still)} fill={N.front} filter="url(#hand-shadow)" {...outline} />
      <Lines lines={kept.flatMap((k) => (k.still ? [k.still] : []))} look={N.kept.front} />
      {fold.flap.length > 0 ? (
        <>
          <g filter="url(#hand-shadow)">
            <polygon points={points(fold.flap)} fill={N.back} {...outline} />
          </g>
          <polygon points={points(fold.flap)} fill="url(#hand-bend)" />
          <Lines lines={kept.flatMap((k) => (k.flap ? [k.flap] : []))} look={N.kept.back} />
        </>
      ) : null}
      {held && ends ? (
        <line
          x1={X(ends[0])}
          y1={Y(ends[0])}
          x2={X(ends[1])}
          y2={Y(ends[1])}
          stroke={N.line.ink}
          strokeWidth={N.line.width * N.unit}
        />
      ) : null}
    </>
  );
}

/** Where a pointer is on the sheet. */
function onSheet(e: PointerEvent<SVGSVGElement>): Vec2 {
  const m = e.currentTarget.getScreenCTM();
  if (!m) return [0, 0];
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
  return [p.x / N.unit, 1 - p.y / N.unit];
}

/** A square of paper folded by its corner: the corner follows the pointer, the paper the corner. */
export function Hand() {
  const [sheet, setSheet] = useState(OPEN);
  const [over, setOver] = useState(false);
  const [holds, setHolds] = useState(false);
  const [motion, setMotion] = useState<Motion | null>(null);
  /** The pointer that holds a corner, how far from the corner it took it, and where the corner is. */
  const hand = useRef<{ id: number; corner: number; off: Vec2; place: Vec2 } | null>(null);

  useEffect(() => {
    if (!motion) return;
    let frame = 0;
    const step = (now: number): void => {
      const t = Math.min(1, Math.max(0, (now - motion.at) / motion.ms));
      const lift = motion.lift * (1 - smooth(t));
      setSheet((s) => {
        const next = {
          ...s,
          place: t === 1 ? motion.to : lerp(motion.from, motion.to, smooth(t)),
          lift,
        };
        return t === 1 ? pressed(next) : next;
      });
      if (t < 1) frame = requestAnimationFrame(step);
      else setMotion(null);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [motion]);

  // The flap lifts as the hand takes it.
  useEffect(() => {
    if (!holds) return;
    let frame = 0;
    let last = performance.now();
    const step = (now: number): void => {
      const more = Math.max(0, now - last) / N.liftMs;
      last = now;
      setSheet((s) => (s.lift < 1 ? { ...s, lift: Math.min(1, s.lift + more) } : s));
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [holds]);

  const take = (e: PointerEvent<SVGSVGElement>): void => {
    if (hand.current || e.button !== 0) return;
    const p = onSheet(e);
    const corner = taken(sheet, p);
    if (corner === null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const place = corner === sheet.corner ? sheet.place : HAND_SHEET[corner]!;
    hand.current = { id: e.pointerId, corner, off: sub(place, p), place };
    setMotion(null);
    setSheet({ ...sheet, corner, place });
    setHolds(true);
  };
  const move = (e: PointerEvent<SVGSVGElement>): void => {
    const p = onSheet(e);
    const h = hand.current;
    if (!h) setOver(taken(sheet, p) !== null);
    else if (h.id === e.pointerId) {
      const place = handPlace(h.corner, add(p, h.off), N.reach, N.near.line);
      h.place = place;
      setSheet((s) => ({ ...s, place }));
    }
  };
  const leave = (e: PointerEvent<SVGSVGElement>): void => {
    const h = hand.current;
    if (h?.id !== e.pointerId) return;
    hand.current = null;
    setHolds(false);
    const to = handRest(h.corner, h.place, N.flatWithin, N.near);
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ms = still ? 1 : N.restMs + N.restMsPerSide * dist(h.place, to);
    setMotion({ at: performance.now(), from: h.place, to, ms, lift: sheet.lift });
  };

  const size = (1 + 2 * N.margin) * N.unit;
  return (
    <main className="lab-hand">
      <p>{holds ? WORDS.holds : isOpen(sheet) ? WORDS.open : WORDS.folded}</p>
      <svg
        viewBox={`${-N.margin * N.unit} ${-N.margin * N.unit} ${size} ${size}`}
        role="img"
        aria-label="A square of paper, folded by its corners"
        data-hand={holds ? 'holds' : over ? 'can' : undefined}
        onPointerDown={take}
        onPointerMove={move}
        onPointerUp={leave}
        onPointerCancel={leave}
        onLostPointerCapture={leave}
      >
        <Paper sheet={sheet} held={holds} />
      </svg>
    </main>
  );
}
