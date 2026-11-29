// Spanwright build entrypoint: copies game/ + screenshots/ to /output and
// writes the make.fun dossier (makefun/dossier/v1) there. Node 22, stdlib only.
//
// Grader contract (see kit starter main.ts): the program is run as
// `node /bot/main.ts` with the working directory OUTSIDE /bot, a read-only
// copy of the repo, no network, MAKEFUN_BOT_DIR=/bot and
// MAKEFUN_OUTPUT_DIR=/output. So the repo root must come from this file's
// own location (or MAKEFUN_BOT_DIR), never from process.cwd(), the output
// dir must come from MAKEFUN_OUTPUT_DIR, and /output itself must not be
// deleted (it may be a mount point) — only our own entries inside it are
// refreshed.
import { buildDossier } from './vendor/makefun-game.ts';
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = process.env.MAKEFUN_BOT_DIR ?? fileURLToPath(new URL('.', import.meta.url));
const OUT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

function main(): void {
  mkdirSync(OUT, { recursive: true });
  for (const dir of ['game', 'screenshots']) {
    const src = join(ROOT, dir);
    if (!existsSync(src)) throw new Error(`missing ${dir}/ next to main.ts`);
    const dst = join(OUT, dir);
    if (existsSync(dst)) rmSync(dst, { recursive: true, force: true });
    cpSync(src, dst, { recursive: true });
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
