// The shape of a model's `about.md` as the chooser shows it (scripts/about-models.ts makes it).

/** A stretch of a paragraph: plain, a title or foreign word, or Japanese writing. */
export type AboutRun = string | { em: string } | { ja: string };

/** Paragraphs, under a heading but for the first part. */
export interface AboutPart {
  heading: string | null;
  paragraphs: AboutRun[][];
}
