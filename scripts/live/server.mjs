import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
export function serve(port=4440) {
 const root=resolve('dist/pages');
 const server=createServer(async(req,res)=>{
  try {let name=decodeURIComponent(new URL(req.url,'http://localhost').pathname);if(name.endsWith('/'))name+='index.html';const file=resolve(root,'.'+name);if(!file.startsWith(root+sep)){res.writeHead(403).end();return;}const body=await readFile(file);const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.json':'application/json','.txt':'text/plain','.wav':'audio/wav'};res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','Cache-Control':'no-store','Content-Length':body.length});res.end(body);} catch {res.writeHead(404).end('Not found');}
 });
 return new Promise((ok,no)=>{server.once('error',no);server.listen(port,'127.0.0.1',()=>ok(server));});
}
if(process.argv[1]?.endsWith('/server.mjs')) {await serve(Number(process.env.LIFT_DEMO_PORT||4440));console.log(`Lift demo: http://127.0.0.1:${process.env.LIFT_DEMO_PORT||4440}/demo/`);}
