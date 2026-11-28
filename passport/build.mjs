import { build } from 'esbuild';
import { mkdir, copyFile } from 'node:fs/promises';
const outdir = new URL('../dist/passport/', import.meta.url).pathname;
await mkdir(outdir, { recursive: true });
await build({ entryPoints: ['passport/content.ts', 'passport/popup.ts', 'passport/bridge.ts'], bundle: true, outdir, platform: 'browser', format: 'iife', target: 'chrome120', legalComments: 'eof' });
for (const file of ['manifest.json', 'popup.html', 'popup.css', 'background.js']) await copyFile(new URL(file, import.meta.url), outdir + file);
console.log(outdir);
