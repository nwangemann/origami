import type { CSSProperties } from 'react';
import { LOCKUP, type LockupSize } from '../design/pages.ts';
import { SITE_NAME } from '../siteName.ts';
import { Mark } from './Mark.tsx';

/**
 * The mark with the site's name: beside it, or under it where the place is square (`stacked`).
 * The size names the mark's side and the name's step of the type scale (`LOCKUP`).
 */
export function Lockup({
  size = 'medium',
  stacked = false,
}: {
  size?: LockupSize;
  stacked?: boolean;
}) {
  const { markPx, name } = (stacked ? LOCKUP.stacked : LOCKUP.beside)[size];
  return (
    <span
      className={stacked ? 'lockup is-stacked' : 'lockup'}
      style={{ '--lockup-side': `${markPx}px` } as CSSProperties}
    >
      <Mark />
      <span className={`lockup-name is-${name}`}>{SITE_NAME}</span>
    </span>
  );
}
