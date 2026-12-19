// node render.js stills <w> <h> <outdir> t1 t2 ...   |  node render.js frames <w> <h> <outdir> <from> <to>
// Frames are 30 fps; motion blur is done inside the page (render() averages subsamples).
const {chromium}=require('playwright');const fs=require('fs');const path=require('path');
(async()=>{
 const [mode,w,h,out,...rest]=process.argv.slice(2);
 const b=await chromium.launch({args:['--allow-file-access-from-files']});const p=await b.newPage({viewport:{width:+w,height:+h}});
 p.on('pageerror',e=>console.log('ERR',e.message));p.on('console',m=>console.log('LOG',m.text()));
 await p.goto('file://'+path.resolve(__dirname,'film.html')+`?w=${w}&h=${h}&v=${process.env.V||'ai'}`);await p.evaluate(()=>window.ready);
 fs.mkdirSync(out,{recursive:true});
 const shot=async(t,file)=>{const d=await p.evaluate(([t,S])=>{render(t,S);return document.getElementById('c').toDataURL("image/jpeg",0.93)},[t,+(process.env.SUB||5)]);fs.writeFileSync(file,Buffer.from(d.split(',')[1],'base64'))};
 if(mode==='stills'){for(const t of rest.map(Number))await shot(t,`${out}/s_${t.toFixed(2)}.jpg`)}
 else{const [a,z]=rest.map(Number);for(let f=a;f<z;f++)await shot(f/30,`${out}/f_${String(f).padStart(5,'0')}.jpg`)}
 await b.close()})();
