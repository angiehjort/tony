import {spawnSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=dirname(fileURLToPath(import.meta.url));
const output=join(root,'output/pdf/tony-field-guide-a3.pdf');
const chrome=process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const profile=mkdtempSync(join(tmpdir(),'tony-poster-print-'));
mkdirSync(dirname(output),{recursive:true});
try {
  const result=spawnSync(chrome,[
    '--headless','--disable-background-networking','--disable-gpu','--no-first-run','--no-default-browser-check',
    `--user-data-dir=${profile}`,'--no-pdf-header-footer',
    '--virtual-time-budget=2500',`--print-to-pdf=${output}`,
    process.env.POSTER_URL || 'http://127.0.0.1:4173/?print=1'
  ],{encoding:'utf8',timeout:30000});
  if(result.error){console.error(result.stderr);throw result.error;}
  if(result.status!==0)throw new Error(result.stderr || `Chrome exited ${result.status}`);
  console.log(output);
}finally{rmSync(profile,{recursive:true,force:true});}
