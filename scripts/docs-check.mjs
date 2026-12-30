import { readFileSync } from 'node:fs';

const problems = [];
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const used = new Set([...Object.keys(pkg.dependencies), ...Object.keys(pkg.devDependencies)]);
const rows = readFileSync('docs/dependencies.md', 'utf8').matchAll(/^\| `([^`]+)`/gm);
const listed = new Set([...rows].map((m) => m[1]));
for (const n of used)
  if (!listed.has(n)) problems.push(`${n} is missing from docs/dependencies.md`);
for (const n of listed) if (!used.has(n)) problems.push(`${n} is documented but not installed`);
// The README is the front page, for visitors. Development detail belongs in docs/development.md.
const INTERNAL = [
  [
    /\bnpm (run )?(check|test|perf|shots|spelling|eval|lint|typecheck|format)\b/,
    'check and test commands',
  ],
  [/\.github\/workflows|\bCI\b|pre-commit|\bhusky\b|\bcommitlint\b/i, 'CI and git hooks'],
  [/\bgit (tag|push)\b/, 'release steps'],
];
readFileSync('README.md', 'utf8')
  .split('\n')
  .forEach((line, i) => {
    for (const [pattern, what] of INTERNAL)
      if (pattern.test(line))
        problems.push(`README.md:${i + 1} has ${what}: move it to docs/development.md`);
  });
if (!readFileSync('README.md', 'utf8').includes('](THIRD_PARTY_NOTICES.md)'))
  problems.push('README.md does not link to THIRD_PARTY_NOTICES.md: its credits must');
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log('docs:check passed');
