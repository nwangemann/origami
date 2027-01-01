import { Lockup } from './Lockup.tsx';
import { loadAgain, NOTICES, TRY_AGAIN, type NoticeKind, type NoticeWords } from './notices.ts';
import { GardenLink } from './TutorialShell.tsx';

interface NoticeProps {
  about: NoticeKind;
  /** The notice is the whole page; otherwise it lies over a page whose words stay. */
  page?: boolean;
}

/** One plain sentence and a way on, for everything that is missing or fails. */
export function Notice({ about, page = false }: NoticeProps) {
  const { words, again, garden, blank = false }: NoticeWords = NOTICES[about];
  // A whole page that says what failed is told at once; one that is simply the page, in turn.
  const ways = (
    <>
      <p role={page ? (again ? 'alert' : 'status') : undefined}>{words}</p>
      {again ? (
        <button type="button" className="ctl-quiet" onClick={loadAgain}>
          {TRY_AGAIN}
        </button>
      ) : null}
      {garden ? <GardenLink /> : null}
    </>
  );
  return page ? (
    <main className={blank ? 'tutorial-notice is-blank' : 'tutorial-notice'}>
      {blank ? <Lockup size="large" stacked /> : null}
      {ways}
    </main>
  ) : (
    <div className="stage-note notice" role="status">
      {ways}
    </div>
  );
}

/**
 * A page on its way that has nothing of its own to show yet. It is blank, so a quick visit sees
 * nothing come and go; after a long wait it is the site's blank page, the mark and the name on the
 * crease lattice (`.wait-sign` in src/index.css holds it back).
 */
export function WaitPage() {
  return (
    <main className="tutorial-notice is-blank wait-sign">
      <Lockup size="large" stacked />
    </main>
  );
}
