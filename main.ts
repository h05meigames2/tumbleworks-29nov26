// Tumbleworks entry program (Node 22, standard library only).
// Copies game/ and screenshots/ from this repository into the output
// directory (MAKEFUN_OUTPUT_DIR, or /output in the grader) and writes
// /output/dossier.json with buildDossier from vendor/makefun-game.ts.
// Running it twice writes byte-identical output.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(new URL('./main.ts', import.meta.url)));
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

function copyTree(from: string, to: string): void {
  if (!existsSync(from)) throw new Error(`missing source directory: ${from}`);
  mkdirSync(to, { recursive: true });
  cpSync(from, to, { recursive: true, dereference: false });
}

// Start from a clean output directory so stale files never leak in.
// Only the directory's CONTENTS are removed, never the directory itself:
// in the grader /output is a mount the program may write inside but not
// delete (removing it needs write permission on its read-only parent /),
// so rmSync(outDir) fails there with EACCES and the run exits 1.
mkdirSync(outDir, { recursive: true });
for (const entry of readdirSync(outDir)) {
  rmSync(join(outDir, entry), { recursive: true, force: true });
}
copyTree(join(repoRoot, 'game'), join(outDir, 'game'));
copyTree(join(repoRoot, 'screenshots'), join(outDir, 'screenshots'));

// The dossier is built from the copied files, exactly as the gate does.
const dossier = buildDossier(outDir, caps);
writeFileSync(join(outDir, 'dossier.json'), dossier);

const gameIndex = readFileSync(join(outDir, 'game', 'index.html'));
console.log(`Tumbleworks entry written to ${outDir} (index.html ${gameIndex.length} bytes, dossier ${dossier.length} bytes).`);
