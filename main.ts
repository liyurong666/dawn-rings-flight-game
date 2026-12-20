// Dawn Rings entrypoint (Node 22, standard library only).
//
// The game is the static site under game/: open game/index.html in a desktop
// browser and it plays offline — keyboard and mouse, no build step, no
// network requests, no libraries. This program hands the entry in: it copies
// game/ and screenshots/ beside this file into /output and writes
// /output/dossier.json, the summary the judge reads, using buildDossier from
// the vendored make.fun library (vendor/makefun-game.ts, copied unchanged
// from the competition kit).
//
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Serve the game locally with any static server, e.g.:
//   npx serve game        (or: python3 -m http.server -d game 8080)

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// Caps the scorer enforces: at most 4 screenshots of 256 KiB each, the game
// tree within its file/byte budget, and a bounded dossier text size.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log('dawn-rings: game, screenshots and dossier.json written to', out);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error('dawn-rings: dossier refused:', err.message);
  process.exitCode = 1;
}
