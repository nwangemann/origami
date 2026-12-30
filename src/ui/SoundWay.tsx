import { useEffect, useRef } from 'react';
import { useLocation, useSearch } from 'wouter';
import { SOUND_WORDS } from '../design/pages.ts';
import { CREASES_PARAM, PRINT_PARAM, ROUTES } from '../routes.ts';
import { chooseSound, hearGarden, soundWaits, useSound } from '../state/sound.ts';
import { Sign } from './Sign.tsx';
import { SIGNS } from './signs.ts';
import './sound.css';

/** The pages that lie in the garden: the first, the chooser and a model's, but for its sheets. */
function useInGarden(): boolean {
  const [path] = useLocation();
  const query = new URLSearchParams(useSearch());
  if (path === ROUTES.home || path === ROUTES.choose) return true;
  return /^\/fold\/[^/]+\/?$/.test(path) && !query.has(PRINT_PARAM) && !query.has(CREASES_PARAM);
}

/**
 * The garden's sound, on or off: one small control in a corner of every page that lies in the
 * garden. It stands beside the pages and stays as they change, and so does what is heard.
 */
export function SoundWay() {
  return useInGarden() ? <Way /> : null;
}

function Way() {
  const way = useRef<HTMLButtonElement>(null);
  const on = useSound((s) => s.on);
  useEffect(() => hearGarden(way.current), []);
  return (
    <button
      ref={way}
      type="button"
      className="ctl-round sound-way"
      aria-label={SOUND_WORDS.way}
      aria-pressed={on}
      title={SOUND_WORDS.way}
      // The first page's opening is skipped by any key but this control's own.
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') e.nativeEvent.stopPropagation();
      }}
      // Asked for on an earlier visit and not yet begun: the press begins it.
      onClick={() => chooseSound(!on || soundWaits())}
    >
      <Sign d={on ? SIGNS.sound : SIGNS.soundOff} />
    </button>
  );
}
