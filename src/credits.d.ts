// A text file asked for with `?credits` comes as data (scripts/credits.ts).
declare module '*.md?credits' {
  const credits: import('./ui/creditsData.ts').CreditsData;
  export default credits;
}
