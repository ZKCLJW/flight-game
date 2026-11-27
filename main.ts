// Ringway Air — handover program for the best-flight-game-20261126-0057 entry (Node 22, standard
// library only).
//
// The game lives in game/ as plain static files (game/index.html and its classic scripts, no
// library, no network request): a chase-view flight game where the pilot threads ten target rings
// down a patchwork valley and lands on the runway at the end of it. This program hands it in: it
// copies game/ and screenshots/ into the output directory, verifies what it copied against the
// scorer's caps, and writes dossier.json with the vendored make.fun library
// (vendor/makefun-game.ts, left exactly as the kit shipped it, because the scorer requires the
// dossier to be byte for byte what its own copy writes).
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Serve the game locally with `node serve.ts`, then open http://localhost:8080.

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps for this bounty: at most 4 screenshots, none over 256 KiB; game/ at most 993
// files and directories and 48 MiB in all. The handover refuses to write a dossier for an output
// that breaks them, so a broken entry fails here, loudly, instead of at grading.
const SHOT_MAX = 4;
const SHOT_MAX_BYTES = 262144;
const GAME_MAX_FILES = 993;
const GAME_MAX_BYTES = 50331648;

function copyIn() {
  mkdirSync(out, { recursive: true });
  cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
  mkdirSync(join(out, 'screenshots'), { recursive: true });
  if (existsSync(join(here, 'screenshots'))) {
    cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
  }
}

function countTree(dir) {
  let files = 0;
  let bytes = 0;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) {
      const sub = countTree(p);
      files += sub.files + 1;
      bytes += sub.bytes;
    } else {
      files += 1;
      bytes += st.size;
    }
  }
  return { files, bytes };
}

function verifyOutput() {
  const problems = [];
  if (!existsSync(join(out, 'game', 'index.html'))) problems.push('game/index.html is missing');
  const game = countTree(join(out, 'game'));
  if (game.files > GAME_MAX_FILES) problems.push(`game/ holds ${game.files} files and directories, over the ${GAME_MAX_FILES} cap`);
  if (game.bytes > GAME_MAX_BYTES) problems.push(`game/ is ${game.bytes} bytes, over the ${GAME_MAX_BYTES} cap`);
  const shots = readdirSync(join(out, 'screenshots')).filter((n) => !n.startsWith('.'));
  if (shots.length < 3 || shots.length > SHOT_MAX) problems.push(`screenshots/ holds ${shots.length} images, outside the 3-${SHOT_MAX} range`);
  for (const name of shots) {
    const size = statSync(join(out, 'screenshots', name)).size;
    if (size > SHOT_MAX_BYTES) problems.push(`screenshots/${name} is ${size} bytes, over the ${SHOT_MAX_BYTES} cap`);
  }
  if (problems.length > 0) {
    throw new Error(`Ringway Air handover refuses this output:\n- ${problems.join('\n- ')}`);
  }
  return { gameFiles: game.files, shots: shots.length };
}

copyIn();
const summary = verifyOutput();
writeFileSync(
  join(out, 'dossier.json'),
  buildDossier(out, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  }),
);
console.log(`Ringway Air handed in: ${summary.gameFiles} game files, ${summary.shots} screenshots, dossier written to ${join(out, 'dossier.json')}`);
