import './lab.css';
import { LOCKUP, SITE_MARK, type LockupSize } from '../design/pages.ts';
import { Lockup } from '../ui/Lockup.tsx';
import { Mark } from '../ui/Mark.tsx';
import { LAB } from './numbers.ts';

const SIZES = Object.keys(LOCKUP.beside) as LockupSize[];

/** `/lab/mark`: the site's mark at every size a page may show it, and the lockups on both grounds. */
export function MarkSheet() {
  return (
    <main className="lab-mark">
      <div className="lab-mark-row">
        {LAB.markSidesPx.map((px) => (
          <figure key={px}>
            <Mark px={px} />
            <figcaption>{px === SITE_MARK.leastPx ? `${px}, the least` : px}</figcaption>
          </figure>
        ))}
      </div>
      {(['washi', 'sumi'] as const).map((ground) => (
        <div key={ground} className={`lab-mark-row is-${ground}`}>
          {SIZES.map((size) => (
            <Lockup key={size} size={size} />
          ))}
          {SIZES.map((size) => (
            <Lockup key={size} size={size} stacked />
          ))}
        </div>
      ))}
    </main>
  );
}
