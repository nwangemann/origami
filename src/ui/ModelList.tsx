import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { CHOOSER } from '../design/pages.ts';
import { smallPictureUrl } from '../pictures/index.ts';
import { marks } from './chooserLanding.ts';
import { labelOf, noteOf } from './chooserWords.ts';
import { LevelKey, LevelMark } from './LevelMark.tsx';
import { findModel, GROUPS } from './menu.ts';

export interface MenuProps {
  /** The model on the stone. */
  wantId: string;
  /** Puts a model on the stone. */
  choose: (id: string) => void;
  /** Puts a model on the stone to look at; the one kept meanwhile is given back by `choose`. */
  look: (id: string) => void;
  /** The model kept while another is only looked at; null while the one on the stone is the kept one. */
  keptId: string | null;
  /** The model marked "Start here", on a first visit. */
  startId: string | null;
}

/** Where a typed letter is text. */
const TEXT_FIELD =
  'textarea, select, [contenteditable], input:not([type="radio"], [type="checkbox"])';

/** The row at the same height as `from` in the column on that side; undefined at the edge. */
function rowAcross(rows: readonly HTMLElement[], from: HTMLElement, side: 1 | -1) {
  const box = from.getBoundingClientRect();
  let nearest: HTMLElement | undefined;
  let least = Infinity;
  for (const row of rows) {
    const b = row.getBoundingClientRect();
    if ((b.left - box.left) * side <= box.width / 2) continue;
    const off = Math.abs(b.top - box.top) + Math.abs(b.left - box.left);
    if (off < least) [least, nearest] = [off, row];
  }
  return nearest;
}

/**
 * The menu beside the model, where there is a mouse and room: the favorites, then every
 * other model by name under its kind, in sight the whole time. A mouse that rests on a name puts that model on the stone to look at; a
 * click keeps it, and a mouse that leaves the list without one gives the kept model back. For the
 * keys the list is one stop: the arrows go from name to name and the model follows, PageUp and
 * PageDown go from group to group. Letters typed anywhere on the page find a name.
 */
export function ModelList({ wantId, choose, look, keptId, startId }: MenuProps) {
  const picked = keptId ?? wantId;
  const [known] = useState(marks);
  const [finding, setFinding] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const rest = useRef(0);
  // Where the mouse was last, and the name it moved on to: a list that scrolls under a mouse at
  // rest brings another name to it, which the visitor has not pointed at.
  const mouse = useRef({ x: NaN, y: NaN, on: null as string | null });
  const typed = useRef({ letters: '', timer: 0 });
  useEffect(
    () => () => {
      window.clearTimeout(rest.current);
      window.clearTimeout(typed.current.timer);
    },
    [],
  );
  // A list with more names than its height scrolls to the one on the stone.
  useEffect(() => {
    list.current
      ?.querySelector(`.menu-row[data-id="${picked}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [picked]);

  const onPointerMove = (e: PointerEvent<HTMLDivElement>): void => {
    if (e.pointerType !== 'mouse') return;
    const m = mouse.current;
    const { clientX: x, clientY: y } = e;
    if (x === m.x && y === m.y) return;
    const row = e.target instanceof Element ? e.target.closest<HTMLElement>('.menu-row') : null;
    const on = row?.dataset.id ?? null;
    const same = on === m.on;
    Object.assign(m, { x, y, on });
    if (same) return;
    window.clearTimeout(rest.current);
    if (on === null) return;
    rest.current = window.setTimeout(() => look(on), CHOOSER.lookAfterMs);
  };
  const lookAway = (): void => {
    window.clearTimeout(rest.current);
    mouse.current.on = null;
    if (keptId !== null) choose(keptId);
  };
  const keep = (id: string): void => {
    window.clearTimeout(rest.current);
    choose(id);
  };

  /** One more letter: the name that the letters typed so far find. */
  const find = (letter: string): string | undefined => {
    const t = typed.current;
    t.letters += letter.toLowerCase();
    window.clearTimeout(t.timer);
    t.timer = window.setTimeout(() => {
      t.letters = '';
      setFinding('');
    }, CHOOSER.findMs);
    setFinding(t.letters);
    return findModel(t.letters);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const rows = [...(list.current?.querySelectorAll<HTMLElement>('.menu-row') ?? [])];
    const at = rows.findIndex((row) => row === document.activeElement);
    const here = rows[at];
    if (!here) return;
    let to: HTMLElement | undefined;
    if (e.key === 'ArrowDown') to = rows[at + 1];
    else if (e.key === 'ArrowUp') to = rows[at - 1];
    else if (e.key === 'ArrowRight') to = rowAcross(rows, here, 1);
    else if (e.key === 'ArrowLeft') to = rowAcross(rows, here, -1);
    else if (e.key === 'Home') to = rows[0];
    else if (e.key === 'End') to = rows.at(-1);
    else if (e.key === 'PageDown' || e.key === 'PageUp') {
      const group = GROUPS.findIndex((g) => g.entries.some((x) => x.id === here.dataset.id));
      const next = GROUPS[group + (e.key === 'PageDown' ? 1 : -1)]?.entries[0]?.id;
      to = rows.find((row) => row.dataset.id === next);
    } else return;
    e.preventDefault();
    to?.focus();
  };

  // Letters find a name wherever the focus is, but where they are text.
  const onLetter = useEffectEvent((e: globalThis.KeyboardEvent): void => {
    // Not from an open dialog: the list is behind it.
    if (document.querySelector('dialog[open]')) return;
    if (e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key.length !== 1 || (e.key === ' ' && typed.current.letters === '')) return;
    if (e.target instanceof Element && e.target.closest(TEXT_FIELD)) return;
    e.preventDefault();
    const id = find(e.key);
    list.current?.querySelector<HTMLElement>(`.menu-row[data-id="${id}"]`)?.focus();
  });
  useEffect(() => {
    const typing = (e: globalThis.KeyboardEvent): void => onLetter(e);
    window.addEventListener('keydown', typing);
    return () => window.removeEventListener('keydown', typing);
  }, []);

  return (
    <div className="menu-list" onPointerMove={onPointerMove} onPointerLeave={lookAway}>
      <div ref={list} className="menu-kinds" onKeyDown={onKeyDown}>
        <div className="menu-columns">
          {GROUPS.map((group) => (
            <section key={group.id} data-group={group.id} aria-labelledby={`menu-${group.id}`}>
              <h2 id={`menu-${group.id}`} className="menu-kind">
                {group.title}
              </h2>
              <ul>
                {group.entries.map((entry) => {
                  const mark = known[entry.id];
                  const start = entry.id === startId;
                  return (
                    <li key={entry.id}>
                      <button
                        type="button"
                        className="menu-row"
                        data-id={entry.id}
                        aria-label={labelOf(entry, mark, start)}
                        aria-current={entry.id === picked ? 'true' : undefined}
                        tabIndex={entry.id === picked ? 0 : -1}
                        onFocus={() => keep(entry.id)}
                        onClick={() => keep(entry.id)}
                      >
                        <img
                          src={smallPictureUrl(entry.id, group.id === 'favorites' ? 128 : 52)}
                          alt=""
                          draggable={false}
                        />
                        <span className="menu-row-name">{entry.title}</span>
                        {/* What was done with a model stands in its level's place, and is short, so
                            that the name stays whole. */}
                        {mark === 'folded' ? (
                          <svg className="menu-tick" viewBox="0 0 10 10">
                            <path d="M1.5 5.5l2.5 2.5 4.5-6" />
                          </svg>
                        ) : mark ? (
                          <span className="menu-note">
                            {mark.step}/{mark.of}
                          </span>
                        ) : start ? (
                          <span className="menu-note">{noteOf(mark, start)}</span>
                        ) : (
                          <LevelMark level={entry.level} />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </div>
      <footer className="menu-list-foot">
        <LevelKey />
        <p className="menu-find" aria-hidden="true">
          {finding ? `Find: ${finding}` : 'Type a name to find it'}
        </p>
      </footer>
    </div>
  );
}
