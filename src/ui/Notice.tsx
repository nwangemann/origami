import { loadAgain, NOTICES, TRY_AGAIN, type NoticeKind } from './notices.ts';
import { GardenLink } from './TutorialShell.tsx';

interface NoticeProps {
  about: NoticeKind;
  /** The notice is the whole page; otherwise it lies over a page whose words stay. */
  page?: boolean;
}

/** One plain sentence and a way on, for everything that is missing or fails. */
export function Notice({ about, page = false }: NoticeProps) {
  const { words, again, garden } = NOTICES[about];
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
    <main className="tutorial-notice">{ways}</main>
  ) : (
    <div className="stage-note notice" role="status">
      {ways}
    </div>
  );
}
