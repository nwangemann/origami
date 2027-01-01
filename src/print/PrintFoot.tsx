import { PRINT_WORDS, SITE_MARK } from '../design/pages.ts';
import { SITE_NAME } from '../siteName.ts';
import { Mark } from '../ui/Mark.tsx';

/** A printed sheet's foot: the site's mark, its name, and the address the sheet came from. */
export function PrintFoot({ address }: { address: string }) {
  return (
    <footer className="print-foot">
      <Mark px={SITE_MARK.leastPx} />
      <span>
        {SITE_NAME} · {PRINT_WORDS.from} {location.host}
        {import.meta.env.BASE_URL.replace(/\/$/, '')}
        {address}
      </span>
    </footer>
  );
}
