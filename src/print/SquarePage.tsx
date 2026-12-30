import { useState } from 'react';
import { Link } from 'wouter';
import { SQUARE_WORDS } from '../design/pages.ts';
import { ROUTES } from '../routes.ts';
import { arrivedFromThePage } from '../ui/arrival.ts';
import { opensHere } from '../ui/leaveTo.ts';
import { drawSquare } from './squareDrawing.ts';
import './print.css';

const drawings = drawSquare();

/**
 * `/square`: how to make a square from Letter or A4, in four drawings. The way back leads to the
 * page the visitor came from, a model's first step among them; opened by its address, to the garden.
 */
export function SquarePage() {
  const [came] = useState(arrivedFromThePage);
  return (
    <main className="print-view square-page">
      <nav className="print-top" aria-label={SQUARE_WORDS.title}>
        <Link
          href={ROUTES.home}
          className="print-back"
          onClick={(e) => {
            if (!came || !opensHere(e)) return;
            e.preventDefault();
            history.back();
          }}
        >
          {came ? SQUARE_WORDS.back : SQUARE_WORDS.garden}
        </Link>
      </nav>
      <article className="print-sheet">
        <header className="print-head">
          <h1>{SQUARE_WORDS.title}</h1>
          <p>{SQUARE_WORDS.about}</p>
          <p className="print-facts">{SQUARE_WORDS.sizes}</p>
        </header>
        <ol className="print-steps">
          {SQUARE_WORDS.steps.map((text, i) => (
            <li key={text}>
              {/* Drawn by this page's own code from its own numbers. */}
              <div
                className="print-drawing"
                dangerouslySetInnerHTML={{ __html: drawings[i] ?? '' }}
              />
              <p>
                <b>{i + 1}</b>
                {text}
              </p>
            </li>
          ))}
        </ol>
      </article>
    </main>
  );
}
