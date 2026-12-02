// pnpm build:assets — generates every game asset into apps/client/public/assets (CREDITS.md):
//   models/   crew, guard, police (rigged, 6 clips), masks (16), kit (~70 pieces),
//             vault-001…004 set pieces, vehicles (van, heli, boat)
//   textures/ wall, floor, metal, marble, glass, wood, carpet, concrete (64–128 px, dithered)
//   fonts/    One Job Display + One Job Body (.ttf)
//   audio/    music/menu|infiltrate|getaway.wav loops, sfx/*.wav
//   brand/    logo.svg, share-card.png, favicon.svg + favicon-32.png (the tab icon), profile-1080.png (social profile picture)
// Output is deterministic: running it twice writes identical bytes.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderSong } from './assets/audio/music';
import { resetSeeds } from './assets/audio/instruments';
import { SFX, finishSfx, resetSfxSeeds } from './assets/audio/sfx';
import { SONGS } from './assets/audio/songs';
import { encodeWav } from './assets/audio/wav';
import { logoSvg, shareCardPng } from './assets/brand';
import { faviconPng, faviconSvg, profilePicturePng } from './assets/favicon';
import { bodyFont, displayFont } from './assets/font/fonts';
import { encodePng } from './assets/lib/png';
import { characterGlb } from './assets/models/characters';
import { kitGlb } from './assets/models/kit';
import { masksGlb } from './assets/models/masks';
import { VAULTS, vaultGlb } from './assets/models/vaults';
import { vehiclesGlb } from './assets/models/vehicles';
import { TEXTURES } from './assets/textures';

export const ASSETS_DIR = fileURLToPath(new URL('../apps/client/public/assets', import.meta.url));

/** Every generated file as [path relative to ASSETS_DIR, bytes]. Audio is optional (slowest). */
export function* generateAssets(
  opts: { audio?: boolean } = {},
): Generator<[string, Uint8Array | string]> {
  for (const kind of ['crew', 'guard', 'police'] as const)
    yield [`models/${kind}.glb`, characterGlb(kind).glb];
  yield ['models/masks.glb', masksGlb().glb];
  yield ['models/kit.glb', kitGlb().glb];
  yield ['models/vehicles.glb', vehiclesGlb().glb];
  for (const v of VAULTS) yield [`models/${v.id}.glb`, vaultGlb(v).glb];
  for (const [name, make] of Object.entries(TEXTURES))
    yield [`textures/${name}.png`, encodePng(make())];
  yield ['fonts/onejob-display.ttf', displayFont()];
  yield ['fonts/onejob-body.ttf', bodyFont()];
  yield ['brand/logo.svg', logoSvg()];
  yield ['brand/share-card.png', shareCardPng()];
  yield ['brand/favicon.svg', faviconSvg()];
  yield ['brand/favicon-32.png', faviconPng()];
  yield ['brand/profile-1080.png', profilePicturePng()];
  if (opts.audio === false) return;
  resetSeeds();
  resetSfxSeeds();
  for (const song of SONGS) yield [`audio/music/${song.name}.wav`, encodeWav(renderSong(song))];
  for (const [name, make] of Object.entries(SFX))
    yield [`audio/sfx/${name}.wav`, encodeWav(finishSfx(name, make()))];
}

function main(): void {
  let files = 0;
  let bytes = 0;
  for (const [rel, data] of generateAssets()) {
    const path = join(ASSETS_DIR, rel);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, data);
    files++;
    bytes += typeof data === 'string' ? data.length : data.byteLength;
  }
  console.log(`wrote ${files} files, ${(bytes / 1024 / 1024).toFixed(2)} MB, to ${ASSETS_DIR}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
