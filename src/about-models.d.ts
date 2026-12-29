// Every published model's `about.md`, by model id (scripts/about-models.ts).
declare module '*/models/index.ts?about' {
  const abouts: Readonly<Record<string, readonly import('./ui/aboutData.ts').AboutPart[]>>;
  export default abouts;
}
