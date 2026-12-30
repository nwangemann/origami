import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { WAIT } from '../design/pages.ts';
import { loadAgain, NOTICES, TRY_AGAIN, WAITING } from './notices.ts';
import { joinWait, leaveWait, onWaitTurned, waitedMs, waitSeenMs } from './waitSign.ts';

function Line({ leaving, over = false }: { leaving: boolean; over?: boolean }) {
  const line = useRef<HTMLDivElement>(null);
  // The line that leaves after a long wait keeps its words while it fades.
  const [long, setLong] = useState(() => waitedMs() >= WAIT.signLongMs);
  /** Whether the page is out of sight (a tab nobody looks at). */
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.hidden);
  useLayoutEffect(() => {
    joinWait(line.current);
    return leaveWait;
  }, []);
  useEffect(() => onWaitTurned(() => setHidden(document.hidden)), []);
  useEffect(() => {
    // A hidden page is not waited for: the long wait is counted from what was spent in sight.
    if (hidden) return;
    const id = setTimeout(() => setLong(true), Math.max(0, WAIT.signLongMs - waitedMs()));
    return () => clearTimeout(id);
  }, [hidden]);
  return (
    <div
      className={leaving ? 'stage-note wait-sign is-leaving' : 'stage-note wait-sign'}
      ref={line}
    >
      <p role={over ? undefined : 'status'}>{long ? NOTICES.slow.words : WAITING}</p>
      {long ? (
        <button type="button" className="ctl-quiet" onClick={loadAgain}>
          {TRY_AGAIN}
        </button>
      ) : null}
    </div>
  );
}

/** The wait is over: the line goes, and no longer speaks to a screen reader. */
function Leaving() {
  const [phase, setPhase] = useState<'staying' | 'leaving' | 'gone'>('staying');
  useEffect(() => {
    // No stay: the scene is here, and the line would lie over it. A line fully in sight fades
    // out; one not yet seen, or still fading in, simply goes (a fade out would start from full).
    const fade = waitSeenMs() >= WAIT.signFadeMs ? WAIT.signOutMs : 0;
    const leave = setTimeout(() => setPhase(fade ? 'leaving' : 'gone'));
    const go = setTimeout(() => setPhase('gone'), fade);
    return () => {
      clearTimeout(leave);
      clearTimeout(go);
    };
  }, []);
  return phase === 'gone' ? null : <Line leaving={phase === 'leaving'} over />;
}

/**
 * One quiet line while the scene is on its way. The stylesheet holds it back until the wait is
 * long, so a quick visit never sees it; when the scene shows it goes. After a very long wait it offers to try again, and the wait goes on beside the offer.
 */
export function WaitSign({ over = false }: { over?: boolean }) {
  return over ? <Leaving /> : <Line leaving={false} />;
}
