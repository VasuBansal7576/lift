// Native Node bootstrap makes `npm run demo` work on a fresh clone, without keys.
import {existsSync} from 'node:fs';
import {spawnSync,spawn} from 'node:child_process';
if(!existsSync('node_modules/esbuild/package.json')) {
 const r=spawnSync('npm',['ci','--no-audit','--no-fund'],{stdio:'inherit'});if(r.status)process.exit(r.status);
}
const r=spawnSync(process.execPath,['scripts/live/build.mjs','--local'],{stdio:'inherit'});if(r.status)process.exit(r.status);
const child=spawn(process.execPath,['scripts/live/server.mjs'],{stdio:'inherit'});
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>child.kill(sig));
child.on('exit',code=>process.exit(code||0));
