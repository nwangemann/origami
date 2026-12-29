// The shape of what the credits page shows. The build makes it from THIRD_PARTY_NOTICES.md and
// LICENSE (scripts/credits.ts), so the page, the plain file beside it and the repository's notices
// are one text.

/** A paragraph, or a list of them. */
export type CreditsBlock = { p: string } | { items: string[] };

export interface CreditsData {
  /** The site's own code and words: the holder's line, the license's short name and its text. */
  own: { holder: string; license: string; text: string };
  /** The sections written by hand, in their order. */
  sections: { heading: string; blocks: CreditsBlock[] }[];
  /** Every package in the built site: its license's name, the whole line and the license text. */
  packages: { name: string; version: string; license: string; line: string; text: string | null }[];
}
