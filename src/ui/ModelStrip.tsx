import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import { createPortal, flushSync } from 'react-dom';
import { CHOOSER, TUTORIAL } from '../design/pages.ts';
import { smallPictureUrl } from '../pictures/index.ts';
import { marks, type Mark } from './chooserLanding.ts';
import { labelOf, noteOf } from './chooserWords.ts';
import { LevelKey, LevelMark } from './LevelMark.tsx';
import { ENTRIES, groupOf, GROUPS, stepFrom, type Entry, type GroupId } from './menu.ts';
import { setCover, setStepper } from './menuLayout.ts';
import type { MenuProps } from './ModelList.tsx';

/** The strip's places: the model on the stone at 0, its neighbors on both sides. */
const PLACES = Array.from(
  { length: 2 * CHOOSER.stripEachSide + 1 },
  (_, k) => k - CHOOSER.stripEachSide,
);

/** A model in the sheet: its picture, its name, and its level and minutes or what was done with it. */
function Card({
  entry,
  current,
  mark,
  start,
  onPick,
}: {
  entry: Entry;
  current: boolean;
  mark: Mark | undefined;
  start: boolean;
  onPick: (id: string) => void;
}) {
  const note = noteOf(mark, start);
  return (
    <button
      type="button"
      className="menu-card"
      aria-label={labelOf(entry, mark, start)}
      aria-current={current ? 'true' : undefined}
      onClick={() => onPick(entry.id)}
    >
      <img src={smallPictureUrl(entry.id, 128)} alt="" draggable={false} />
      <span className="menu-card-name">{entry.title}</span>
      <span className="menu-card-facts">
        {note ? (
          <span className="menu-note">{note}</span>
        ) : (
          <>
            <LevelMark level={entry.level} />
            {entry.minutes}&nbsp;min
          </>
        )}
      </span>
    </button>
  );
}

/**
 * The sheet of all the models, over the words and never over the model: the favorites, then
 * the rest by kind, and the groups' names are a row that jumps to each. Its contents are made when it is first opened.
 */
function ModelSheet({
  dialog,
  opener,
  made,
  wantId,
  startId,
  onPick,
  onClose,
}: {
  dialog: React.RefObject<HTMLDialogElement | null>;
  /** Is given the way to open it, once it is `made`. */
  opener: React.RefObject<(() => void) | null>;
  made: boolean;
  wantId: string;
  startId: string | null;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const [known] = useState(marks);
  const [near, setNear] = useState<GroupId | null>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const chips = useRef<HTMLElement>(null);
  // A press on the handle: where it began, and whether it has moved too far to be a tap.
  const pull = useRef<{ x: number; y: number } | null>(null);
  const pulled = useRef(false);
  // The group jumped to stays the marked one, though the list's end may keep it from the top, until
  // the visitor scrolls.
  const jumped = useRef(false);
  const close = (): void => dialog.current?.close();

  // The model is fitted into what the sheet leaves of the page: its own size, not where it is
  // drawn, since it is still on its way in. A closed sheet has none.
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    const watch = new ResizeObserver(() => {
      const [width, height] = [el.offsetWidth, el.offsetHeight];
      if (height === 0) setCover(null);
      else setCover(width < innerWidth ? { bottom: 0, left: width } : { bottom: height, left: 0 });
    });
    watch.observe(el);
    return () => {
      watch.disconnect();
      setCover(null);
    };
  }, [dialog]);

  const mark = (group: GroupId): void => {
    if (group === near) return;
    setNear(group);
    chips.current
      ?.querySelector(`[data-group="${group}"]`)
      ?.scrollIntoView({ block: 'nearest', inline: 'center' });
  };
  const onScroll = (): void => {
    const box = scroll.current;
    if (!box || jumped.current) return;
    const line = box.getBoundingClientRect().top + box.clientHeight * CHOOSER.kindLineShare;
    const heads = [...box.querySelectorAll('section')];
    const at = heads.findLastIndex((s) => s.getBoundingClientRect().top <= line);
    mark(GROUPS[Math.max(0, at)]!.id);
  };
  const byHand = (): void => {
    jumped.current = false;
  };
  const jump = (group: GroupId, behavior?: ScrollBehavior): void => {
    jumped.current = true;
    mark(group);
    scroll.current
      ?.querySelector(`section[data-group="${group}"]`)
      ?.scrollIntoView({ block: 'start', ...(behavior ? { behavior } : {}) });
  };
  // Opened, it stands at the group of the model on the stone, with the focus on that model.
  const open = (): void => {
    dialog.current?.showModal();
    const group = groupOf(wantId);
    if (group) jump(group, 'instant');
    const card = scroll.current?.querySelector<HTMLElement>('.menu-card[aria-current="true"]');
    card?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    card?.focus({ preventScroll: true });
  };
  useImperativeHandle(opener, () => open);
  // The handle pulls the sheet back the way it came: down, or to the left where it stands at the
  // page's left side.
  const onPull = (e: PointerEvent<HTMLButtonElement>): void => {
    if (e.type === 'pointerdown') {
      pull.current = { x: e.clientX, y: e.clientY };
      pulled.current = false;
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    const from = pull.current;
    if (!from) return;
    if (e.type !== 'pointermove') {
      pull.current = null;
      return;
    }
    const [dx, dy] = [e.clientX - from.x, e.clientY - from.y];
    if (Math.hypot(dx, dy) > TUTORIAL.dragThresholdPx) pulled.current = true;
    const atSide = (dialog.current?.offsetWidth ?? innerWidth) < innerWidth;
    if ((atSide ? -dx : dy) > CHOOSER.sheetPullPx) {
      pull.current = null;
      close();
    }
  };
  // A mouse ends a pull with a click, which is not a press; a key's click has no count.
  const onHandle = (e: MouseEvent<HTMLButtonElement>): void => {
    if (e.detail === 0 || !pulled.current) close();
  };

  return (
    <dialog
      ref={dialog}
      className="menu-sheet"
      aria-label="All models"
      onClose={onClose}
      // Its own box is covered by what it holds: a press that reaches it is on the backdrop.
      onClick={(e: MouseEvent<HTMLDialogElement>) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      {made ? (
        <>
          <button
            type="button"
            className="menu-handle"
            aria-label="Close the list"
            onClick={onHandle}
            onPointerDown={onPull}
            onPointerMove={onPull}
            onPointerUp={onPull}
            onPointerCancel={onPull}
          />
          <nav ref={chips} className="menu-chips" aria-label="Kinds">
            {GROUPS.map((g) => (
              <button
                key={g.id}
                type="button"
                className="menu-chip"
                data-group={g.id}
                aria-current={g.id === near ? 'true' : undefined}
                onClick={() => jump(g.id)}
              >
                {g.title}
              </button>
            ))}
          </nav>
          <div
            ref={scroll}
            className="menu-sheet-scroll"
            onScroll={onScroll}
            onPointerDown={byHand}
            onWheel={byHand}
            onKeyDown={byHand}
          >
            {GROUPS.map((g) => (
              <section key={g.id} data-group={g.id} aria-labelledby={`menu-${g.id}`}>
                <h2 id={`menu-${g.id}`} className="menu-kind">
                  {g.title}
                  <span aria-hidden="true"> · {g.entries.length}</span>
                </h2>
                <ul className="menu-grid">
                  {g.entries.map((e) => (
                    <li key={e.id}>
                      <Card
                        entry={e}
                        current={e.id === wantId}
                        mark={known[e.id]}
                        start={e.id === startId}
                        onPick={onPick}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            <LevelKey />
          </div>
        </>
      ) : null}
    </dialog>
  );
}

/**
 * The menu over the words, for a touch screen or a small one: the model on the stone and its
 * neighbors as small pictures, and the way to the sheet of all of them. A swipe on the model moves
 * along the same strip. For the keys the strip is one stop, and the arrows move along it.
 */
export function ModelStrip({ wantId, choose, startId }: MenuProps) {
  const [made, setMade] = useState(false);
  const opener = useRef<(() => void) | null>(null);
  const sheet = useRef<HTMLDialogElement>(null);
  const picked = useRef(false);

  const step = (by: 1 | -1): void => {
    const to = stepFrom(wantId, by);
    if (to) choose(to.id);
  };
  useEffect(() => {
    setStepper(step);
    return () => setStepper(null);
  });

  const open = (): void => {
    flushSync(() => setMade(true));
    opener.current?.();
  };
  const pick = (id: string): void => {
    picked.current = true;
    choose(id);
    sheet.current?.close();
  };
  const onClose = (): void => {
    if (!picked.current) return;
    picked.current = false;
    // A model was picked: the next thing is the way into its fold.
    document.querySelector<HTMLElement>('.chooser-foot .ctl-main')?.focus({ preventScroll: true });
  };
  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>): void => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowRight') step(1);
    else if (e.key === 'ArrowLeft') step(-1);
    else return;
    e.preventDefault();
  };

  return (
    <div className="menu-strip">
      <ul className="menu-thumbs" onKeyDown={onKeyDown}>
        {PLACES.map((place) => {
          const entry = stepFrom(wantId, place);
          return (
            // Named by its place, not its model: the focus stays in the middle as the models move.
            <li key={place} data-far={Math.abs(place) > 1 ? '' : undefined}>
              {entry ? (
                <button
                  type="button"
                  className="menu-thumb"
                  aria-label={entry.title}
                  aria-current={place === 0 ? 'true' : undefined}
                  tabIndex={place === 0 ? 0 : -1}
                  title={entry.title}
                  onClick={() => choose(entry.id)}
                >
                  <img src={smallPictureUrl(entry.id, 128)} alt="" draggable={false} />
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
      <button type="button" className="ctl-quiet menu-all" aria-haspopup="dialog" onClick={open}>
        All {ENTRIES.length}
        <span className="menu-all-word"> models</span>
      </button>
      {/* Outside the page's own boxes, whose styles and stacking are not the sheet's. */}
      {createPortal(
        <ModelSheet
          dialog={sheet}
          opener={opener}
          made={made}
          wantId={wantId}
          startId={startId}
          onPick={pick}
          onClose={onClose}
        />,
        document.body,
      )}
    </div>
  );
}
