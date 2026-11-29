import { build } from 'esbuild';
import { mkdir, copyFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export async function buildPassport(destination = fileURLToPath(new URL('../dist/passport/', import.meta.url))) {
  const outdir = resolve(destination);
  await mkdir(outdir, { recursive: true });
  const result = await build({
    entryPoints: ['passport/content.ts', 'passport/popup.ts', 'passport/bridge.ts', 'passport/background.ts',
      { in: 'runtime/activation-observer.js', out: 'activation-observer' }],
    bundle: true, outdir, platform: 'browser', format: 'iife', target: 'chrome120',
    legalComments: 'eof', metafile: true, logLevel: 'silent',
  });
  for (const file of ['manifest.json', 'popup.html', 'popup.css'])
    await copyFile(new URL(file, import.meta.url), join(outdir, file));
  return { outdir, metafile: result.metafile };
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const index = process.argv.indexOf('--out');
  console.log((await buildPassport(index < 0 ? undefined : process.argv[index + 1])).outdir);
}
