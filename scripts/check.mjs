// `npm run check`: every check a commit must pass, each an npm script of its own, run at the same
// time. None reads what another writes. Each one's output is printed whole, in the order below,
// and all of them run to their end, so one run names every fault; any that fails fails the check. A part
// still running after the time limit is ended and counts as failed.
import { spawn } from 'node:child_process';

const PARTS = [
  'spelling',
  'format:check',
  'lint',
  'build',
  'validate:models',
  'ties',
  'layers',
  'guard',
  'docs:check',
];

/** The longest a part may run, ms: many times what the slowest needs, on a slow machine too. */
const LIMIT = 5 * 60 * 1000;

/** The parts still running. Each leads a process group, so what npm started ends with it. */
const alive = new Set();
const end = (child) => {
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch {
    // It has ended by itself.
  }
};
for (const [signal, code] of [
  ['SIGINT', 130],
  ['SIGTERM', 143],
]) {
  process.on(signal, () => {
    alive.forEach(end);
    process.exit(code);
  });
}

/** Runs one npm script and keeps what it prints. */
const run = (name) =>
  new Promise((done) => {
    const began = performance.now();
    const output = [];
    const child = spawn('npm', ['run', name], {
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
    });
    alive.add(child);
    const timer = setTimeout(() => {
      output.push(Buffer.from(`${name}: ended after ${LIMIT / 1000} s without finishing\n`));
      end(child);
    }, LIMIT);
    child.stdout.on('data', (chunk) => output.push(chunk));
    child.stderr.on('data', (chunk) => output.push(chunk));
    const finish = (ok) => {
      clearTimeout(timer);
      alive.delete(child);
      done({ name, ok, output, seconds: ((performance.now() - began) / 1000).toFixed(1) });
    };
    child.on('error', (error) => {
      output.push(Buffer.from(`${error.message}\n`));
      finish(false);
    });
    // Ended by a signal, the code is null: that is no pass.
    child.on('close', (code) => finish(code === 0));
  });

const running = PARTS.map(run);
const failed = [];
for (const part of running) {
  const { name, ok, output, seconds } = await part;
  process.stdout.write(Buffer.concat(output));
  console.log(`check: ${name} ${ok ? 'passed' : 'FAILED'} (${seconds} s)`);
  if (!ok) failed.push(name);
}
if (failed.length > 0) {
  console.error(`check: failed: ${failed.join(', ')}`);
  process.exitCode = 1;
} else {
  console.log(`check: all ${PARTS.length} parts passed`);
}
