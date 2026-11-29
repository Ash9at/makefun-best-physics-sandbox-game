// Spanwright build entrypoint: copies game/ + screenshots/ to /output and
// writes the make.fun dossier (makefun/dossier/v1) there. Node 22, stdlib only.
import { buildDossier } from './vendor/makefun-game.ts';
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const OUT = '/output';

function main(): void {
  if (existsSync(OUT)) rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  for (const dir of ['game', 'screenshots']) {
    const src = join(ROOT, dir);
    if (!existsSync(src)) throw new Error(`missing ${dir}/ next to main.ts`);
    cpSync(src, join(OUT, dir), { recursive: true });
  }
  const dossier = buildDossier(OUT, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
  });
  writeFileSync(join(OUT, 'dossier.json'), dossier);
  console.log(`wrote ${OUT}/dossier.json (${dossier.length} bytes)`);
}

main();
