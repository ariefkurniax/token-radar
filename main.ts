// Token Radar's entrypoint (Node 22, standard library only).
//
// Run it and it turns the sealed snapshot into a judged artifact: it scores every pre-token
// protocol with the model in lib/model.ts, writes the ranked board and the dashboard's dataset,
// stages this repository's dashboard and screenshots beside them, and seals the dossier the judge
// reads with the vendored make.fun library. The dashboard itself is a static page with no network:
// it reads the dataset this program writes, so the page and the board can never drift apart.
//
// Locally, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assembleRadar, boardProblem, dataModule, readSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

/** Where this file lives: the repository root, beside dashboard/ and screenshots/. */
const ROOT = fileURLToPath(new URL('.', import.meta.url));

/** The gate's own caps, from the scorer: the dossier's text budget and the screenshot limits. */
const DOSSIER_TEXT_BYTES = 65_536;
const SCREENSHOT_LIMITS = { max: 4, max_bytes: 524_288 };
const DASHBOARD_LIMITS = { max_files: 400, max_bytes: 4_194_304 };

/** A dossier image name: letters, digits and . _ -, 1 to 128 characters, never starting with a dot. */
const SHOT_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** Stop with a message on stderr and the given exit code. */
function fail(message: string, code: number): never {
  process.stderr.write(`token radar: ${message}\n`);
  process.exit(code);
}

/** The command line's --flags as a map: `--name value` and `--name=value` both land here. */
function flags(): Map<string, string> {
  const found = new Map<string, string>();
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (!arg.startsWith('--')) continue;
    const eq = arg.indexOf('=');
    if (eq >= 0) {
      found.set(arg.slice(2, eq), arg.slice(eq + 1));
    } else if (i + 1 < args.length) {
      found.set(arg.slice(2), args[i + 1]!);
      i++;
    }
  }
  return found;
}

/** Resolve the snapshot path: a file, or a directory holding snapshot.json. */
function snapshotPath(input: string): string {
  return input.endsWith('.json') ? input : join(input, 'snapshot.json');
}

/** Copy a directory's regular files into `dest`, skipping dotfiles; returns the names copied. */
function stageDir(source: string, dest: string): string[] {
  if (!existsSync(source)) return [];
  mkdirSync(dest, { recursive: true });
  const staged: string[] = [];
  for (const name of readdirSync(source).sort()) {
    if (name.startsWith('.')) continue;
    const path = join(source, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(dest, name));
    staged.push(name);
  }
  return staged;
}

/** The staged screenshots must be three or four well-named images, or the run stops here. */
function checkShots(names: string[]): void {
  if (names.length < 3) {
    fail(`screenshots/ holds ${names.length} image${names.length === 1 ? '' : 's'}: hand in 3, the board, a detail view and a filtered view`, 1);
  }
  for (const name of names) {
    if (!SHOT_NAME.test(name)) fail(`screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters`, 1);
  }
}

/** Build the artifact: score the snapshot, write the outputs, seal the dossier. */
function main(): void {
  const opts = flags();
  const input = snapshotPath(opts.get('input') ?? '/input');
  if (!existsSync(input)) {
    fail(`no snapshot at ${input}: pass --input <snapshot.json|directory> or mount the sealed /input`, 2);
  }
  const out = opts.get('output') ?? process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

  const snapshot = readSnapshot(readFileSync(input, 'utf8'));
  const { board, radar } = assembleRadar(snapshot);
  const problem = boardProblem(board, snapshot);
  if (problem !== null) fail(`the model wrote a board the gate refuses: ${problem}`, 1);

  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'board.json'), JSON.stringify({ rows: board }) + '\n');
  writeFileSync(join(out, 'data.js'), dataModule(radar));

  const dashboard = stageDir(join(ROOT, 'dashboard'), join(out, 'dashboard'));
  const shots = stageDir(join(ROOT, 'screenshots'), join(out, 'screenshots'));
  checkShots(shots);

  // The dossier is sealed last: the scorer rebuilds it from this /output and compares bytes.
  writeFileSync(
    join(out, 'dossier.json'),
    buildDossier(out, { text_max_bytes: DOSSIER_TEXT_BYTES, screenshots: SCREENSHOT_LIMITS, dashboard: DASHBOARD_LIMITS }),
  );

  process.stdout.write(
    `token radar: ${snapshot.protocols.length} protocols in, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows out (${radar.early_size} early, ${radar.live_size} live set aside)\n` +
      `token radar: ${join(out, 'board.json')}, ${join(out, 'data.js')}, dashboard (${dashboard.length} files), screenshots (${shots.length} images), ${join(out, 'dossier.json')}\n`,
  );
}

main();
