import http from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {watch} from 'node:fs';
import {resolve,dirname,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'dist');
const port=Number(process.env.PORT||4173);
const clients=new Set();
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  if(url.pathname==='/__events'){
    res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});
    res.write(': connected\n\n');clients.add(res);req.on('close',()=>clients.delete(res));return;
  }
  try{
    const target=resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
    if(!target.startsWith(root+sep)){res.writeHead(403);res.end('Forbidden');return;}
    if(!(await stat(target)).isFile())throw new Error('Not a file');
    const body=await readFile(target);
    res.writeHead(200,{'Content-Type':mime[extname(target)]||'application/octet-stream','Cache-Control':'no-store'});res.end(body);
  }catch{res.writeHead(404);res.end('Not found');}
});
let changed;
const watcher=watch(root,{recursive:true},()=>{clearTimeout(changed);changed=setTimeout(()=>{for(const client of clients)client.write('data: reload\n\n');},100);});
server.listen(port,'127.0.0.1',()=>console.log(`Tony poster preview: http://127.0.0.1:${port}`));
server.on('error',error=>{console.error(error.message);process.exit(1);});
function close(){watcher.close();for(const client of clients)client.end();server.close(()=>process.exit(0));}
process.on('SIGINT',close);process.on('SIGTERM',close);
