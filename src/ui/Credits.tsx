import { useEffect, useRef } from 'react';
import data from '../../THIRD_PARTY_NOTICES.md?credits';
import { NOTICES_FILE } from '../siteName.ts';
import { arrivedFromThePage } from './arrival.ts';
import './credits.css';
import { CreditsFrame } from './CreditsFrame.tsx';

/** A license's whole text, folded away until it is asked for. */
function Folded({ text }: { text: string }) {
  return (
    <details className="credits-text">
      <summary>License text</summary>
      <pre>{text}</pre>
    </details>
  );
}

/**
 * `/credits`: who made what the site is built from, in the site's own type. The words are the
 * repository's notices and license, read by the build (scripts/credits.ts); the same packages
 * stand in the plain file beside the page, which the last line links.
 */
export function Credits() {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // Reached from the garden, the page starts at its heading; opened by its address, focus stays.
    if (arrivedFromThePage() && document.activeElement === document.body) heading.current?.focus();
  }, []);
  return (
    <CreditsFrame heading={heading}>
      <section>
        <h2>This site</h2>
        <p>
          The site's own code, pictures and words. {data.own.holder}, under the {data.own.license}{' '}
          license.
        </p>
        <Folded text={data.own.text} />
      </section>
      {data.sections.map(({ heading: title, blocks }) => (
        <section key={title}>
          <h2>{title}</h2>
          {blocks.map((block) =>
            'p' in block ? (
              <p key={block.p}>{block.p}</p>
            ) : (
              <ul key={block.items[0]}>
                {block.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            ),
          )}
        </section>
      ))}
      <section>
        <h2>Packages</h2>
        <p>The packages whose code or files are in this site, each with its license.</p>
        <ul className="credits-packages">
          {data.packages.map(({ name, version, license, line, text }) => (
            <li key={name}>
              <details>
                <summary>
                  <span className="credits-name">
                    {name} <span className="credits-version">{version}</span>
                  </span>
                  <span className="credits-license">{license}</span>
                </summary>
                <p>{line}</p>
                {text === null ? null : <pre>{text}</pre>}
              </details>
            </li>
          ))}
        </ul>
      </section>
      <p className="credits-plain">
        <a href={import.meta.env.BASE_URL + NOTICES_FILE}>The packages as a plain text file</a>
      </p>
    </CreditsFrame>
  );
}
