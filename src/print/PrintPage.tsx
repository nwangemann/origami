import { useMemo } from 'react';
import { Link } from 'wouter';
import { CREASE_WORDS, PRINT_WORDS } from '../design/pages.ts';
import { det } from '../engine/geom/iso.ts';
import { xfOf } from '../engine/state.ts';
import { siteOf } from '../modelSites.ts';
import { pictureUrl } from '../pictures/index.ts';
import { classAddress, printAddress, ROUTES } from '../routes.ts';
import { factsOf, lineOf, nameInSentence } from '../ui/chooserWords.ts';
import { SheetLines } from '../ui/Keepsake.tsx';
import { Lockup } from '../ui/Lockup.tsx';
import { Notice } from '../ui/Notice.tsx';
import { catalogEntry } from '../ui/useModel.ts';
import { CreaseLegend } from './CreaseLegend.tsx';
import { drawCreases } from './creaseDrawing.ts';
import { drawStep } from './flatDrawing.ts';
import { line } from './legendLine.tsx';
import { PrintFoot } from './PrintFoot.tsx';
import { PRINT } from './numbers.ts';
import { useCompiled } from './useCompiled.ts';
import './print.css';

/** A drawing made by this page's own code from the model's numbers: no words of anyone's are in it. */
const Drawn = ({ svg }: { svg: string }) => (
  <div className="print-drawing" dangerouslySetInnerHTML={{ __html: svg }} />
);

/** An arrow of the legend, along a path. */
const way = (d: string) => (
  <svg viewBox="0 0 14 4" aria-hidden="true">
    <path
      d={d}
      fill="none"
      stroke={PRINT.mark}
      strokeWidth={PRINT.arrow}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/** A broad arrow of the legend: filled, or hollow. */
const broad = (filled: boolean) => (
  <svg viewBox="0 0 14 4" aria-hidden="true">
    <path
      d="M10 2L7.2 0.3V1.2H4V2.8H7.2V3.7Z"
      fill={filled ? PRINT.mark : 'none'}
      stroke={PRINT.mark}
      strokeWidth={PRINT.arrow}
      strokeLinejoin="round"
    />
  </svg>
);

/** A line to write a name on: the steps and the crease pattern each have one, since sheets come apart. */
const NameLine = () => <p className="print-name">{PRINT_WORDS.name}</p>;

/** What the marks mean: each drawn as the steps draw it. */
function Legend() {
  return (
    <ul className="print-legend">
      <li>
        {line(PRINT.valleyDash)}
        {PRINT_WORDS.valley}
      </li>
      <li>
        {line(PRINT.mountainDash)}
        {PRINT_WORDS.mountain}
      </li>
      <li>
        {way('M1 3Q7 -1 13 3M11.2 1L13 3L10.6 3.6M2.8 1L1 3L3.4 3.6')}
        {PRINT_WORDS.unfold}
      </li>
      <li>
        {way(
          'M1 2.6C5 3.6 8.2 3 8.2 1.6C8.2 0.4 6 0.4 6 1.6C6 3 9 3.6 13 2.6M11.2 1.4L13 2.6L11 3.6',
        )}
        {PRINT_WORDS.turn}
      </li>
      <li>
        {way('M8.2 3.3A1.6 1.6 0 1 0 5.8 3.3M6.2 2L5.8 3.3L4.4 3.1')}
        {PRINT_WORDS.rotate}
      </li>
      <li>
        {broad(true)}
        {PRINT_WORDS.push}
      </li>
      <li>
        {broad(false)}
        {PRINT_WORDS.open}
      </li>
      <li>
        {way('M1 2Q7 -1 13 1.2M11.1 0.3L13 1.2L11 1.7M1 2Q7 5 13 2.8M10.4 3.7L13 2.8')}
        {PRINT_WORDS.pair}
      </li>
    </ul>
  );
}

/**
 * A model's steps as a sheet to print: each step's paper drawn flat from above with its fold lines
 * and arrows, its sentence under it, and the finished model last. The same page on a screen, with
 * a button that prints it. For a class it has room for a name, and the crease pattern on a sheet
 * of its own after the steps. It asks for the model's script alone: no scene and no baked motion.
 */
export function PrintPage({ id, forClass }: { id: string; forClass: boolean }) {
  const entry = catalogEntry(id);
  const site = siteOf(id);
  const model = useCompiled(id);
  const drawings = useMemo(
    () => (model && model !== 'failed' ? model.steps.map((_, j) => drawStep(model, j).svg) : []),
    [model],
  );
  const pattern = useMemo(
    () =>
      forClass && model && model !== 'failed'
        ? drawCreases(model, CREASE_WORDS.drawing(nameInSentence(id)))
        : '',
    [forClass, model, id],
  );
  if (!entry || !site) return <Notice about="noPage" page />;
  if (model === 'failed') return <Notice about="broke" page />;
  const fold = ROUTES.fold.replace(':id', id);
  const picture = pictureUrl(id);
  const first = model?.states[0];
  const colored = first ? det(xfOf(first, first.leaves[0]!)) > 0 : false;
  return (
    <main className="print-view" aria-busy={model === null}>
      <nav className="print-top" aria-label={PRINT_WORDS.wayInFull}>
        <Link href={fold} className="print-back">
          {PRINT_WORDS.back}
        </Link>
        <button
          type="button"
          className="ctl-main print-go"
          disabled={model === null}
          onClick={() => window.print()}
        >
          {PRINT_WORDS.print}
        </button>
      </nav>
      <article className="print-sheet">
        <p className="print-kind">
          <Link href={forClass ? printAddress(id) : classAddress(id)}>
            {forClass ? PRINT_WORDS.alone : PRINT_WORDS.forClass}
          </Link>
        </p>
        {forClass ? <NameLine /> : null}
        <header className="print-head">
          {/* The model's own sheet with every crease, the words, and whose page this is. */}
          <div className="print-head-row">
            {model ? <SheetLines model={model} /> : null}
            <div className="print-head-words">
              <h1>{site.meta.title}</h1>
              <p className="print-facts">{factsOf(site.meta, model?.steps.length)}</p>
              <p>
                {lineOf(site)} {model ? (colored ? PRINT_WORDS.colored : PRINT_WORDS.white) : null}
              </p>
            </div>
            {/* A class's sheet has the line for a name there; its foot still says whose it is. */}
            {forClass ? null : <Lockup size="small" />}
          </div>
          <Legend />
        </header>
        {model ? (
          <ol className="print-steps">
            {model.steps.map((step, j) => (
              <li key={j}>
                <Drawn svg={drawings[j] ?? ''} />
                <p>
                  <b>{j + 1}</b>
                  {step.text}
                </p>
              </li>
            ))}
            <li className="print-end">
              <div className="print-drawing">{picture ? <img src={picture} alt="" /> : null}</div>
              <p>{PRINT_WORDS.finished(nameInSentence(id))}</p>
            </li>
          </ol>
        ) : null}
        <PrintFoot address={fold} />
      </article>
      {pattern ? (
        <section className="print-sheet crease-sheet print-second">
          <NameLine />
          <header className="print-head">
            <h2>{site.meta.title}</h2>
            <p className="print-facts">{CREASE_WORDS.title}</p>
            <p>{CREASE_WORDS.seen}</p>
            <CreaseLegend />
          </header>
          {/* Drawn by this page's own code from the model's numbers and its title. */}
          <div className="crease-drawing" dangerouslySetInnerHTML={{ __html: pattern }} />
        </section>
      ) : null}
    </main>
  );
}
