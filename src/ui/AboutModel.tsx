import { Fragment, useEffect, useRef, useState, type MouseEvent } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { askTwice } from '../askTwice.ts';
import { ABOUT, CHOOSER, CREASE_WORDS, WATCH_WORDS } from '../design/pages.ts';
import { creasesAddress, routerBase, watchAddress } from '../routes.ts';
import type { AboutPart, AboutRun } from './aboutData.ts';
import { useMenuLayout } from './menuLayout.ts';
import { Notice } from './Notice.tsx';

/** What the sheet holds: a model's name with its text, or how far that has come. */
interface Shown {
  title: string;
  text: readonly AboutPart[] | 'coming' | 'failed';
}

const partsOf = (id: string): Promise<readonly AboutPart[]> =>
  askTwice(() => import('./aboutTexts.ts')).then((m) => m.default[id] ?? []);

function Run({ run }: { run: AboutRun }) {
  if (typeof run === 'string') return run;
  return 'em' in run ? <em>{run.em}</em> : <span lang="ja">{run.ja}</span>;
}

function Text({ parts }: { parts: readonly AboutPart[] }) {
  return parts.map(({ heading, paragraphs }) => (
    <Fragment key={heading}>
      {heading ? <h2>{heading}</h2> : null}
      {paragraphs.map((runs, i) => (
        <p key={i}>
          {runs.map((run, j) => (
            <Run key={j} run={run} />
          ))}
        </p>
      ))}
    </Fragment>
  ));
}

/**
 * The way to a model's history, beside its name, and the sheet that holds it. The texts are asked
 * for at the first press. The sheet opens with its words, so that it does not change size in
 * sight; on a slow line it opens without them and says that they are coming.
 */
export function AboutModel({ id, title }: { id: string; title: string }) {
  const layout = useMenuLayout();
  const [shown, setShown] = useState<Shown | null>(null);
  const way = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const words = useRef<HTMLDivElement>(null);
  /** The press that is being answered; a later one, or another model, ends it. */
  const press = useRef(0);
  /** The model the page shows, null once it has gone. */
  const onPage = useRef<string | null>(null);
  useEffect(() => {
    onPage.current = id;
    press.current++;
    dialog.current?.close();
    return () => {
      onPage.current = null;
    };
  }, [id]);

  const open = async (): Promise<void> => {
    const mine = ++press.current;
    const show = (text: Shown['text']): void => {
      if (press.current !== mine || onPage.current !== id) return;
      flushSync(() => setShown({ title, text }));
      if (dialog.current?.open !== false) return;
      // Safari gives a pressed button no focus, and a closed dialog gives it back where it was.
      way.current?.focus({ preventScroll: true });
      dialog.current.showModal();
      // On the text, the arrow keys scroll it.
      words.current?.focus({ preventScroll: true });
      if (words.current) words.current.scrollTop = 0;
    };
    const slow = window.setTimeout(() => show('coming'), CHOOSER.aboutWaitMs);
    const text = await partsOf(id).catch(() => 'failed' as const);
    window.clearTimeout(slow);
    show(text);
  };
  const close = (): void => dialog.current?.close();

  return (
    <>
      <button
        ref={way}
        type="button"
        className="ctl-quiet chooser-about"
        aria-label={ABOUT.wayInFull}
        aria-haspopup="dialog"
        onClick={() => void open()}
      >
        {ABOUT.way}
      </button>
      {/* Outside the page's own boxes, whose styles and stacking are not the sheet's. */}
      {createPortal(
        <dialog
          ref={dialog}
          className="about-sheet"
          data-menu={layout}
          aria-labelledby="about-title"
          // Closed while its words are still coming, it is not opened again by them.
          onClose={() => {
            press.current++;
          }}
          // Its own box is covered by what it holds: a press that reaches it is on the backdrop.
          onClick={(e: MouseEvent<HTMLDialogElement>) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          {shown ? (
            <>
              <div className="about-head">
                <h1 id="about-title">{shown.title}</h1>
                <button type="button" className="ctl-quiet" onClick={close}>
                  {ABOUT.close}
                </button>
              </div>
              <div
                ref={words}
                className="about-text"
                role="region"
                aria-labelledby="about-title"
                tabIndex={0}
              >
                {shown.text === 'coming' ? (
                  <p role="status">{ABOUT.waiting}</p>
                ) : shown.text === 'failed' ? (
                  <Notice about="about" />
                ) : (
                  <Text parts={shown.text} />
                )}
                {/* Pages of their own, loaded afresh, as the printed page is. */}
                <p className="about-more">
                  <a href={routerBase(import.meta.env.BASE_URL) + watchAddress(id)}>
                    {WATCH_WORDS.way}
                  </a>
                  <a href={routerBase(import.meta.env.BASE_URL) + creasesAddress(id)}>
                    {CREASE_WORDS.way}
                  </a>
                </p>
              </div>
            </>
          ) : null}
        </dialog>,
        document.body,
      )}
    </>
  );
}
