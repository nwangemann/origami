import { useMemo } from 'react';
import { Link } from 'wouter';
import { CREASE_WORDS, PRINT_WORDS } from '../design/pages.ts';
import { siteOf } from '../modelSites.ts';
import { ROUTES } from '../routes.ts';
import { SITE_NAME } from '../siteName.ts';
import { nameInSentence } from '../ui/chooserWords.ts';
import { Notice } from '../ui/Notice.tsx';
import { catalogEntry } from '../ui/useModel.ts';
import { CreaseLegend } from './CreaseLegend.tsx';
import { drawCreases } from './creaseDrawing.ts';
import { toFold } from './foldFile.ts';
import { useCompiled } from './useCompiled.ts';
import './print.css';

/** Saves the model as a FOLD file, made at the press. */
function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const way = document.createElement('a');
  way.href = url;
  way.download = name;
  way.click();
  // Not at once: some browsers read the address after the press is over.
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

/**
 * A model's crease pattern: the unfolded sheet with every fold line, and the model as a FOLD file.
 * Like the printed page it asks for the model's script alone.
 */
export function CreasePage({ id }: { id: string }) {
  const site = siteOf(id);
  const model = useCompiled(id);
  const svg = useMemo(
    () =>
      model && model !== 'failed'
        ? drawCreases(model, CREASE_WORDS.drawing(nameInSentence(id)))
        : '',
    [model, id],
  );
  if (!catalogEntry(id) || !site) return <Notice about="noPage" page />;
  if (model === 'failed') return <Notice about="broke" page />;
  const fold = ROUTES.fold.replace(':id', id);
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
          onClick={() => model && download(`${id}.fold`, `${JSON.stringify(toFold(model))}\n`)}
        >
          {CREASE_WORDS.download}
        </button>
      </nav>
      <article className="print-sheet crease-sheet">
        <header className="print-head">
          <h1>{site.meta.title}</h1>
          <p className="print-facts">{CREASE_WORDS.title}</p>
          <p>{CREASE_WORDS.seen}</p>
          <CreaseLegend />
        </header>
        {/* Drawn by this page's own code from the model's numbers and its title. */}
        <div className="crease-drawing" dangerouslySetInnerHTML={{ __html: svg }} />
        <footer className="print-foot">
          {SITE_NAME} · {PRINT_WORDS.from} {location.host}
          {import.meta.env.BASE_URL.replace(/\/$/, '')}
          {fold}
        </footer>
      </article>
    </main>
  );
}
