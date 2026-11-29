import {readdir,readFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {config as dotenv} from 'dotenv';
import {homedir} from 'node:os';
dotenv({path:resolve(homedir(),'.config/lift/lift.env'),quiet:true});
const secrets=Object.entries(process.env).filter(([k,v])=>/TOKEN|SERVER_KEY|PASSWORD|SECRET|GEMINI_API_KEY/.test(k)&&v?.length>=8).map(([,v])=>v);
let files=0, bytes=0;const failures=[];
async function walk(dir) {for(const ent of await readdir(dir,{withFileTypes:true})){const path=join(dir,ent.name);if(ent.isDirectory())await walk(path);else{const b=await readFile(path);files++;bytes+=b.length;const s=b.toString('utf8');if(/ser\.[a-zA-Z0-9_-]{8,}|Api-Key|AIza[a-zA-Z0-9_-]{20,}|gh[pousr]_[a-zA-Z0-9_]{20,}/.test(s)||secrets.some(v=>b.includes(Buffer.from(v))))failures.push(path);}}}
await walk('dist/pages');
console.log(JSON.stringify({scan:'built Pages artifact',files,bytes,privateCredentialValuesChecked:secrets.length,patterns:['server-key prefix','Api-Key','Google token','GitHub token'],findings:failures.length,filesWithFindings:failures},null,2));
if(failures.length)process.exitCode=1;
