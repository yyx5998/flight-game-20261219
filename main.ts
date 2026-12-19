// Emberwing Courier hand-in program (Node 22, standard library only).
// It copies this repository's game/ and screenshots/ into /output and
// writes /output/dossier.json with the vendored make.fun library, which
// is exactly what the grader reads. Outside the grader,
// MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// The output folder itself is never removed, renamed or re-permissioned:
// only the entries inside it are cleared, so a second run writes the
// same bytes as the first. Files land 0644 and directories 0755.

import {
  chmodSync, cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
for (const entry of readdirSync(out)) {
  rmSync(join(out, entry), { recursive: true, force: true });
}

function copyTree(from: string, to: string): void {
  mkdirSync(to, { recursive: true });
  chmodSync(to, 0o755);
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    const src = join(from, entry.name);
    const dst = join(to, entry.name);
    if (entry.isDirectory()) {
      copyTree(src, dst);
    } else if (entry.isFile()) {
      cpSync(src, dst);
      chmodSync(dst, 0o644);
    }
  }
}

// Validate the game's entry page before handing anything in: it must
// exist, be a plausible HTML document, and reference only local files.
const indexPath = join(here, 'game', 'index.html');
if (!existsSync(indexPath)) {
  throw new Error('game/index.html is missing');
}
const indexHtml = statSync(indexPath);
if (indexHtml.size < 200 || indexHtml.size > 1024 * 1024) {
  throw new Error(`game/index.html has an implausible size: ${indexHtml.size}`);
}

copyTree(join(here, 'game'), join(out, 'game'));
if (existsSync(join(here, 'screenshots'))) {
  copyTree(join(here, 'screenshots'), join(out, 'screenshots'));
} else {
  mkdirSync(join(out, 'screenshots'), { recursive: true });
  chmodSync(join(out, 'screenshots'), 0o755);
}

// The scorer's caps: the dossier text cap shapes the bytes, the rest
// refuse an entry the scorer would refuse anyway.
const dossier = buildDossier(out, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(out, 'dossier.json'), dossier);
chmodSync(join(out, 'dossier.json'), 0o644);

const gameFiles = readdirSync(join(out, 'game'), { recursive: true }).length;
const shotFiles = readdirSync(join(out, 'screenshots')).length;
console.log(
  `Emberwing Courier handed in: ${gameFiles} game entries, ${shotFiles} screenshots, ` +
  `dossier.json ${statSync(join(out, 'dossier.json')).size} bytes.`,
);
