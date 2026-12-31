// American spelling in every tracked text file: `npm run spelling`, the first part of `check`.
// Every word counts, and every part of an identifier (`sheetMetres` fails). A line that must
// quote a word carries the marker `spelling-ok`.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const MARKER = 'spelling-ok';
/** Files that are read. Baked data and lock files are not prose. */
const TEXT = /\.(md|ts|tsx|mjs|js|css|html|yml|yaml)$|^\.husky\/[^/_]+$/;
const SELF = 'scripts/spelling-check.mjs';

const OUR = 'colour|favour|flavour|honour|labour|neighbour|behaviour|harbour|rumour|vapour|humour';
const RE = 'centre|metre|litre|fibre|theatre|calibre|lustre|sombre';
const ISE =
  'organis|realis|recognis|optimis|initialis|normalis|quantis|visualis|minimis|maximis|summaris|' +
  'emphasis|customis|synchronis|serialis|categoris|prioritis|stabilis|utilis|specialis|' +
  'generalis|linearis|penalis|finalis|standardis|characteris|apologis|authoris|capitalis|' +
  'centralis|digitis|equalis|formalis|harmonis|localis|materialis|memoris|modernis|neutralis|' +
  'parameteris|randomis|rasteris|regularis|symbolis|tokenis|vectoris|criticis|polaris|familiaris';
const LL = 'modell|labell|travell|cancell|levell|channell|signall|tunnell|diall|fuell';
/** One lower-case word (or one part of an identifier) spelled the British way. */
const BRITISH = new RegExp(
  '^(?:' +
    [
      `[a-z]*(?:${OUR})(?:s|ed|ing|ful|less|able|ly|hood|al|ist|ise|ize)*`,
      'gr(?:e)y(?:s|ed|er|ing|ish|scale)?',
      `[a-z]*(?:${RE})[sd]?|centring`,
      `[a-z]*(?:${ISE})(?:e|ed|es|er|ers|ing|ation|ations|able)`,
      'analys(?:e|ed|er|ers|ing)|catalys(?:e|ed|ing)|paralys(?:e|ed|ing)',
      `(?:${LL})(?:ed|ing|er|ers)`,
      'licences?|defences?|offences?|pretences?|artefacts?|programmes?|whilst|moulds?|moulded',
      'catalogu(?:e|es|ed|ing)',
    ].join('|') +
    ')$',
);

const parts = (word) =>
  word
    .split(/[_$\d]+|(?<=[a-z])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/)
    .filter(Boolean)
    .map((p) => p.toLowerCase());
const british = (word) => parts(word).some((p) => BRITISH.test(p));

const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
  .split('\0')
  .filter((f) => TEXT.test(f) && f !== SELF);
const problems = [];
for (const file of files) {
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    continue; // deleted in the working tree
  }
  text.split('\n').forEach((line, i) => {
    if (line.includes(MARKER)) return;
    for (const w of new Set(line.match(/[A-Za-z][A-Za-z\d_$]*/g) ?? []))
      if (british(w)) problems.push(`${file}:${i + 1} "${w}"`);
  });
}
if (problems.length) {
  console.error(
    `British spelling (write American English; a line that must quote the word carries ` +
      `"${MARKER}"):\n${problems.join('\n')}`,
  );
  process.exit(1);
}
console.log('spelling passed');
