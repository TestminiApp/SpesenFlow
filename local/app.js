'use strict';
const $=id=>document.getElementById(id), pf=$('profile'), ef=$('entry');
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const money=c=>(c/100).toLocaleString('de-DE',{style:'currency',currency:'EUR'});
let state={profile:{name:'',bank:'',iban:''},receipts:[],closed:{}},db,editing=null,busy=false;
const status=t=>$('status').textContent=t;
const openDB=()=>new Promise((resolve,reject)=>{const r=indexedDB.open('spesenflow-local',1);r.onupgradeneeded=()=>r.result.createObjectStore('data');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
const read=()=>new Promise((resolve,reject)=>{const r=db.transaction('data').objectStore('data').get('state');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
const save=next=>new Promise((resolve,reject)=>{const t=db.transaction('data','readwrite');t.objectStore('data').put(next,'state');t.oncomplete=()=>{state=next;resolve()};t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error)});
const run=fn=>async e=>{e?.preventDefault();if(busy)return;busy=true;try{await fn(e)}catch(err){alert('Fehler: '+err.message)}finally{busy=false}};
const field=(f,k)=>f.elements.namedItem(k);
const formData=f=>Object.fromEntries(new FormData(f));
const node=(tag,text,parent)=>{const n=document.createElement(tag);n.textContent=text;parent.append(n);return n};
const button=(text,parent,fn)=>{const b=node('button',text,parent);b.type='button';b.onclick=run(fn);return b};
const month=()=>$('month').value;
const reportMonth=r=>r.reportMonth||r.date.slice(0,7);
const reset=()=>{attachments=[];ocrSeq++;drawAttachments();editing=null;ef.reset();field(ef,'date').value='';field(ef,'reportMonth').value=month()||today().slice(0,7)};
const loadProfile=()=>Object.keys(state.profile).forEach(k=>{if(field(pf,k))field(pf,k).value=state.profile[k]});
const fileData=f=>new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.readAsDataURL(f)});
function render(){
 const m=month(),closed=state.closed[m],p=closed?.profile||state.profile,rows=state.receipts.filter(r=>reportMonth(r)===m).sort((a,b)=>a.date.localeCompare(b.date));
 $('heading').textContent='Monatsabrechnung '+m+(closed?' · abgeschlossen':' · Entwurf');
 $('person').textContent=[p.name,p.bank,p.iban].filter(Boolean).join(' · ');
 $('total').textContent=money(rows.reduce((s,r)=>s+r.cents,0))+' · '+rows.length+' Belege';
 $('receipts').replaceChildren();$('originals').replaceChildren();$('close').disabled=!!closed;
 rows.forEach((r,i)=>{const a=node('article','',$('receipts'));node('strong',(i+1)+'. '+r.date+' · '+r.merchant+' · '+money(r.cents),a);node('small','Erfasst: '+(r.recordedAt||'nicht dokumentiert'),a);node('p',[r.description,r.project].filter(Boolean).join(' · '),a);
 if(!closed){button('Bearbeiten',a,()=>{editing=r.id;field(ef,'reportMonth').value=reportMonth(r);attachments=receiptFiles(r).map(a=>({...a}));drawAttachments();for(const k of ['date','merchant','description','project'])field(ef,k).value=r[k];field(ef,'amount').value=(r.cents/100).toFixed(2);ef.scrollIntoView()});button('Löschen',a,async()=>{if(confirm('Beleg löschen?')){await save({...state,receipts:state.receipts.filter(x=>x.id!==r.id)});reset();render()}})}
 const o=node('article','',$('originals'));o.className='original';node('h3','Originalbeleg '+(i+1),o);for(const [j,file] of receiptFiles(r).entries()){const pages=file.pages||[file.crop||file.data];for(const [k,src] of pages.entries()){const page=node('div','',o);page.className='attachment-page';node('p',file.name+' · Seite '+(k+1),page);const img=document.createElement('img');img.src=src;img.alt='Beleg '+(i+1)+' Anlage '+(j+1);page.append(img)}if(file.type==='application/pdf'){const link=node('a','Original-PDF öffnen',o);link.href=file.data;link.download=file.name;link.className='no-print'}}
 });
}
pf.onsubmit=run(async()=>{await save({...state,profile:formData(pf)});render();status('Profil gespeichert')});
ef.onsubmit=run(async()=>{const v=formData(ef),old=state.receipts.find(r=>r.id===editing),f=$('photo').files[0],cents=Math.round(Number(v.amount)*100);if(!Number.isSafeInteger(cents)||cents<=0)throw Error('Ungültiger Betrag');if(state.closed[v.reportMonth]||old&&state.closed[reportMonth(old)])throw Error('Monat abgeschlossen');if(importing)throw Error('Bitte Import abwarten');if(!attachments.length)throw Error('Bitte mindestens eine Anlage hinzufügen');if(state.receipts.some(r=>r.id!==editing&&r.date===v.date&&r.cents===cents&&r.merchant.trim().toLowerCase()===v.merchant.trim().toLowerCase())&&!confirm('Möglicher doppelter Beleg. Trotzdem speichern?'))return;
 const photo=attachments.find(a=>a.type.startsWith('image/'))?.data||'';const r={id:editing||crypto.randomUUID(),date:v.date,reportMonth:v.reportMonth,recordedAt:old?old.recordedAt||null:today(),merchant:v.merchant.trim(),cents,description:v.description,project:v.project,photo,attachments:attachments.slice()};const learned={...(state.learned||{})};if(lastMerchant&&v.merchant.trim())learned[lastMerchant.toLowerCase()]=v.merchant.trim();await save({...state,learned,receipts:[...state.receipts.filter(x=>x.id!==r.id),r]});$('month').value=v.reportMonth;reset();render();status('Beleg gespeichert')});
$('cancel').onclick=reset;$('month').onchange=()=>{if(!editing)field(ef,'reportMonth').value=month();render()};$('print').onclick=run(makeReportPDF);
$('close').onclick=run(async()=>{const m=month();if(!state.profile.name.trim())throw Error('Bitte Profil ergänzen');if(!state.receipts.some(r=>reportMonth(r)===m))throw Error('Keine Belege');if(!state.closed[m]&&confirm('Monat endgültig abschließen? Danach keine Änderungen. PDF separat versenden.')){await save({...state,closed:{...state.closed,[m]:{profile:{...state.profile},at:new Date().toISOString()}}});reset();render()}});
const bytes=s=>new TextEncoder().encode(s), b64=a=>{let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s)},unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function key(p,s){const k=await crypto.subtle.importKey('raw',bytes(p),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt:s,iterations:600000,hash:'SHA-256'},k,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
$('backup').onclick=run(async()=>{const p=prompt('Backup-Passwort (mindestens 12 Zeichen):');if(!p)return;if(p.length<12||prompt('Passwort wiederholen:')!==p)throw Error('Passwort zu kurz oder nicht identisch');const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(p,salt),bytes(JSON.stringify(state)));const blob=new Blob([JSON.stringify({version:1,salt:b64(salt),iv:b64(iv),data:b64(new Uint8Array(cipher))})],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='spesenflow-'+today()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);status('Backup exportiert. Datei sicher aufbewahren.')});
function valid(s){return s&&s.profile&&['name','bank','iban'].every(k=>typeof s.profile[k]==='string')&&Array.isArray(s.receipts)&&s.closed&&typeof s.closed==='object'&&s.receipts.every(r=>typeof r.id==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(r.date)&&Number.isSafeInteger(r.cents)&&r.cents>0&&['merchant','description','project'].every(k=>typeof r[k]==='string')&&(Array.isArray(r.attachments)?r.attachments.length>0&&r.attachments.every(a=>a&&typeof a.name==='string'&&typeof a.type==='string'&&typeof a.data==='string'&&(a.type==='application/pdf'?a.data.startsWith('data:application/pdf')&&Array.isArray(a.pages)&&a.pages.length>0&&a.pages.every(p=>/^data:image\//.test(p)): /^data:image\//.test(a.data))):/^data:image\//.test(r.photo)))&&Object.values(s.closed).every(c=>c&&c.profile&&['name','bank','iban'].every(k=>typeof c.profile[k]==='string'))}
$('restore').onchange=run(async()=>{const f=$('restore').files[0];if(!f)return;const p=prompt('Backup-Passwort:');if(!p)return;const b=JSON.parse(await f.text());if(b.version!==1)throw Error('Unbekannte Backup-Version');const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(b.iv)},await key(p,unb64(b.salt)),unb64(b.data));const s=JSON.parse(new TextDecoder().decode(plain));if(!valid(s))throw Error('Ungültiges Backup');if(confirm('Alle aktuellen lokalen Daten durch Backup ersetzen?')){await save(s);loadProfile();reset();render();status('Backup wiederhergestellt')} $('restore').value=''});
(async()=>{try{db=await openDB();state=await read()||state;$('month').value=today().slice(0,7);loadProfile();reset();render();if(navigator.storage?.persist)navigator.storage.persist().catch(()=>{});if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>status('Offline-Installation nicht verfügbar'))}catch(e){alert('Lokale Datenbank nicht verfügbar: '+e.message);document.querySelectorAll('button').forEach(b=>b.disabled=true)}})();

/* Local OCR: engine assets downloaded from pinned CDN versions; images stay in worker. */
const ocrInfo=document.createElement('p');ocrInfo.setAttribute('role','status');$('photo').after(ocrInfo);
let ocrWorker,ocrSeq=0,ocrQueue=Promise.resolve();
function parseReceipt(text){
 const lines=text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 const date=text.match(/\b(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4}|\d{2})\b/);
 let iso='';if(date){const y=date[3].length===2?'20'+date[3]:date[3];const d=y+'-'+date[2].padStart(2,'0')+'-'+date[1].padStart(2,'0');const t=new Date(d+'T12:00:00Z');if(!isNaN(t)&&t.toISOString().slice(0,10)===d)iso=d}
 const totals=lines.filter(x=>/\b(bruttoumsatz|bruttobetrag|rechnungsbetrag|gesamt(?:betrag|summe)?|endbetrag|zu zahlen|zahlbetrag|total|summe|betrag)\b/i.test(x)&&!/netto|mwst|steuer|zwischen|rabatt|gegeben|rückgeld/i.test(x));
 let amount='';for(const line of totals){const matches=line.match(/\d[\d.]*,\d{2}\b/g)||line.match(/\d+\.\d{2}\b/g);if(matches){const raw=matches.at(-1);amount=raw.includes(',')?raw.replace(/\./g,'').replace(',','.'):raw}}
 const merchant=lines.slice(0,12).find(x=>/^[\p{L}][\p{L} .&'-]{3,55}$/u.test(x)&&!/rechnung|kassenbon|beleg|willkommen|datum|straße|strasse|^\d|https?:|www\./i.test(x)&&x.split(/\s+/).some(w=>w.length>=4))||'';
 const known=/deutsche\s+post|\bsche\s+post\b/i.test(text)?'Deutsche Post AG':merchant;const description=/frankierlabel|briefporto|briefversand/i.test(text)?'Porto – Briefversand':/diesel|super e10|kraftstoff/i.test(text)?'Kraftstoff': '';return {date:iso,amount,merchant:known,description};
}
async function loadOCR(){if(!window.Tesseract){await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';s.onload=resolve;s.onerror=()=>reject(Error('OCR-Komponenten konnten nicht geladen werden'));document.head.append(s)})}
 if(!ocrWorker)ocrWorker=await Tesseract.createWorker('deu+eng',1,{workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js',corePath:'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1',langPath:'https://tessdata.projectnaptha.com/4.0.0',logger:m=>{if(m.status==='recognizing text')ocrInfo.textContent='Beleg wird gelesen: '+Math.round(m.progress*100)+' %'}});
 return ocrWorker;
}
async function prepareReceipt(file){
 const url=URL.createObjectURL(file);
 try{const img=new Image();img.src=url;await img.decode();const scale=Math.min(1,2200/Math.max(img.width,img.height));const canvas=document.createElement('canvas');canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0,canvas.width,canvas.height);const d=ctx.getImageData(0,0,canvas.width,canvas.height),a=d.data;const hist=new Uint32Array(256);for(let i=0;i<a.length;i+=4){const g=Math.round(.299*a[i]+.587*a[i+1]+.114*a[i+2]);hist[g]++;a[i]=a[i+1]=a[i+2]=g}let lo=0,hi=255,n=0;while(lo<255&&(n+=hist[lo])<canvas.width*canvas.height*.03)lo++;n=0;while(hi>lo&&(n+=hist[hi])<canvas.width*canvas.height*.03)hi--;for(let i=0;i<a.length;i+=4){const g=Math.max(0,Math.min(255,(a[i]-lo)*255/Math.max(1,hi-lo)));a[i]=a[i+1]=a[i+2]=g}ctx.putImageData(d,0,0);return await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Bildaufbereitung fehlgeschlagen')),'image/png'))}finally{URL.revokeObjectURL(url)}
}

let attachments=[],importing=false,lastMerchant='';
function receiptFiles(r){return r.attachments|| (r.photo?[{name:'Belegfoto',type:'image/jpeg',data:r.photo}]:[])}
const attachmentList=document.createElement('div');ocrInfo.after(attachmentList);
const pdfInput=document.createElement('input');pdfInput.type='file';pdfInput.accept='application/pdf,image/*';pdfInput.multiple=true;const lab=node('label','PDF oder Fotos hinzufügen',attachmentList.parentNode);lab.append(pdfInput);attachmentList.after(lab);
function drawAttachments(){attachmentList.replaceChildren();attachments.forEach((a,i)=>{const row=node('div', (i+1)+'. '+a.name,attachmentList);const img=document.createElement('img');img.src=a.pages?.[0]||a.crop||a.data;img.style.maxHeight='90px';row.append(img);if(a.type.startsWith('image/'))button('Zuschnitt anpassen',row,()=>editCrop(a));button('Entfernen',row,()=>{attachments.splice(i,1);ocrSeq++;drawAttachments()});if(i>0)button('Nach oben',row,()=>{[attachments[i-1],attachments[i]]=[attachments[i],attachments[i-1]];drawAttachments()})})}
let pdfModule;
async function pdfLib(){if(!pdfModule){pdfModule=await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs');pdfModule.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs'}return pdfModule}
async function readPDF(file){const lib=await pdfLib(),doc=await lib.getDocument({data:await file.arrayBuffer(),isEvalSupported:false}).promise;let text='',pages=[];try{for(let i=1;i<=doc.numPages;i++){const p=await doc.getPage(i),v=p.getViewport({scale:1.6}),canvas=document.createElement('canvas');canvas.width=Math.ceil(v.width);canvas.height=Math.ceil(v.height);await p.render({canvasContext:canvas.getContext('2d'),viewport:v}).promise;const content=await p.getTextContent();let t=content.items.map(x=>x.str+(x.hasEOL?'\n':' ')).join('');if(t.trim().length<30){try{const worker=await loadOCR();t=(await worker.recognize(canvas)).data.text}catch{}}text+=t+'\n';pages.push(canvas.toDataURL('image/jpeg',.9));p.cleanup();canvas.width=canvas.height=1}return {text,pages}}finally{await doc.destroy()}}
async function importFiles(input){if(importing)return;const files=Array.from(input.files);input.value='';if(!files.length)return;importing=true;const seq=++ocrSeq;const initial=Object.fromEntries(['date','merchant','amount','description'].map(k=>[k,field(ef,k).value]));let texts=[];try{for(const file of files){if(seq!==ocrSeq)break;if(file.size>30*1024*1024)throw Error('Maximal 30 MB pro Datei');ocrInfo.textContent='Verarbeite '+file.name;const data=await fileData(file);let a={name:file.name,type:file.type,data};if(file.type==='application/pdf'||/\.pdf$/i.test(file.name)){const p=await readPDF(file);a.type='application/pdf';a.data=data.replace(/^data:[^;]*;/,'data:application/pdf;');a.pages=p.pages;a.text=p.text}else if(file.type.startsWith('image/')){try{a.crop=await autoCrop(data)}catch{}try{const worker=await loadOCR();a.text=await recognizeVariants(worker,a.crop?await (await fetch(a.crop)).blob():file)}catch{a.text=''}}else throw Error('Nur Bilder oder PDF');if(seq!==ocrSeq)break;attachments.push(a);drawAttachments()}if(seq===ocrSeq){texts=attachments.map(a=>a.text||'');const values=parseReceipt(texts.join('\n'));lastMerchant=values.merchant;values.merchant=(state.learned||{})[values.merchant.toLowerCase()]||values.merchant;for(const [k,v] of Object.entries(values)){const input=field(ef,k);if(v&&input.value===initial[k]&&(!editing||!initial[k])&&(!initial[k]||k==='date'&&initial[k]===today()))input.value=v}ocrInfo.textContent='Import abgeschlossen. '+(['date','merchant','amount'].filter(k=>!field(ef,k).value).length?'Nicht alle Angaben erkannt. Bitte fehlende Felder ergänzen.':'Alle Pflichtangaben bitte kontrollieren.')}}catch(e){ocrInfo.textContent='Importfehler: '+e.message}finally{importing=false}}
$('photo').addEventListener('change',()=>importFiles($('photo')));pdfInput.addEventListener('change',()=>importFiles(pdfInput));ef.addEventListener('reset',()=>{lastMerchant='';ocrInfo.textContent=''});

let reportPDFUrl=null,reportPDFFile=null;
async function makeReportPDF(){
 const m=month(),rows=state.receipts.filter(r=>reportMonth(r)===m).sort((a,b)=>a.date.localeCompare(b.date));if(!rows.length)throw Error('Keine Belege in diesem Abrechnungsmonat');
 const out=$('pdfResult');out.replaceChildren();out.textContent='PDF wird erstellt …';
 try{
 const lib=await import('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/+esm'),doc=await lib.PDFDocument.create(),font=await doc.embedFont(lib.StandardFonts.Helvetica),bold=await doc.embedFont(lib.StandardFonts.HelveticaBold);
 let page,y;const clean=s=>String(s??'').replace(/[^\x20-\x7e\xa0-\xff€–]/g,'?');
 function newPage(){page=doc.addPage([595.28,841.89]);y=790}
 function line(s,size=11,strong=false){const ft=strong?bold:font;let rest=clean(s);while(rest.length){let n=rest.length;while(n>1&&ft.widthOfTextAtSize(rest.slice(0,n),size)>495)n--;if(y<55)newPage();page.drawText(rest.slice(0,n),{x:50,y,size,font:ft});y-=size+7;rest=rest.slice(n)}}
 newPage();line('SpesenFlow – Kupfer Gastro',18,true);line('Monatsabrechnung '+m,16,true);const p=state.closed[m]?.profile||state.profile;line('Status: '+(state.closed[m]?'Abgeschlossen':'Entwurf'));line('Name: '+p.name);line('Bank: '+p.bank);line('IBAN: '+p.iban);line('Gesamtsumme: '+money(rows.reduce((s,r)=>s+r.cents,0)),15,true);y-=12;
 for(const [i,r] of rows.entries()){line((i+1)+'. '+r.date+' | '+r.merchant+' | '+money(r.cents),11,true);line('Erfasst: '+(r.recordedAt||'nicht dokumentiert'));if(r.description||r.project)line([r.description,r.project].filter(Boolean).join(' | '));y-=7}

 let sheet=null,slot=0;
 function sheetPage(){sheet=doc.addPage([595.28,841.89]);sheet.drawText('Beleganlagen – '+m,{x:40,y:805,size:14,font:bold});slot=0}
 for(const [i,r] of rows.entries()){for(const a of receiptFiles(r)){
 if(a.type==='application/pdf'){sheet=null;slot=0;const src=await lib.PDFDocument.load(unb64(a.data.split(',')[1]));for(const p of await doc.copyPages(src,src.getPageIndices()))doc.addPage(p);continue}
 const img=new Image();img.src=a.crop||a.data;await img.decode();const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;canvas.getContext('2d').drawImage(img,0,0);const embedded=await doc.embedJpg(unb64(canvas.toDataURL('image/jpeg',.94).split(',')[1]));canvas.width=canvas.height=1;
 const ratio=embedded.height/embedded.width,small=ratio>=1.15&&ratio<=3.2;
 if(!small){sheet=null;slot=0;newPage();line('Originalbeleg '+(i+1)+' – '+r.merchant,12,true);const scale=Math.min(495/embedded.width,720/embedded.height);page.drawImage(embedded,{x:50,y:y-embedded.height*scale,width:embedded.width*scale,height:embedded.height*scale});continue}
 if(!sheet||slot>=4)sheetPage();const x=40+(slot%2)*265,top=770-Math.floor(slot/2)*365;sheet.drawText('Beleg '+(i+1)+' | '+clean(r.date),{x,y:top,size:10,font:bold});const scale=Math.min(245/embedded.width,330/embedded.height);sheet.drawImage(embedded,{x,y:top-16-embedded.height*scale,width:embedded.width*scale,height:embedded.height*scale});slot++;
 }}
 const data=await doc.save();if(reportPDFUrl)URL.revokeObjectURL(reportPDFUrl);reportPDFFile=new File([data],'SpesenFlow-'+m+'.pdf',{type:'application/pdf'});reportPDFUrl=URL.createObjectURL(reportPDFFile);out.replaceChildren();const a=node('a','PDF öffnen / speichern',out);a.href=reportPDFUrl;a.target='_blank';a.rel='noopener';a.download=reportPDFFile.name;const share=node('button','PDF teilen / E-Mail',out);share.type='button';share.onclick=()=>{if(navigator.canShare?.({files:[reportPDFFile]}))navigator.share({files:[reportPDFFile]}).catch(e=>{if(e.name!=='AbortError')alert(e.message)});else alert('Bitte PDF speichern und in Mail anhängen.')};
 }catch(e){out.textContent='PDF-Erstellung fehlgeschlagen: '+e.message;throw e}
}

async function recognizeVariants(worker,file){
 const prepared=await prepareReceipt(file),results=[];
 for(const image of [prepared,file]){
  try{const r=await worker.recognize(image);results.push(r.data)}catch{}
 }
 if(!results.length)return '';
 const score=r=>{const p=parseReceipt(r.text);return (p.date?35:0)+(p.amount?40:0)+(p.merchant?10:0)+(r.confidence||0)/5};
 results.sort((a,b)=>score(b)-score(a));return results[0].text;
}
const retryOCR=node('button','Belege erneut erkennen',attachmentList.parentNode);retryOCR.type='button';attachmentList.after(retryOCR);
retryOCR.onclick=run(async()=>{if(importing||!attachments.length)return;importing=true;const seq=++ocrSeq;try{for(const a of attachments){if(a.type==='application/pdf')continue;ocrInfo.textContent='Erneute Erkennung …';const worker=await loadOCR();a.text=await recognizeVariants(worker,await (await fetch(a.crop||a.data)).blob())}if(seq!==ocrSeq)return;const p=parseReceipt(attachments.map(a=>a.text||'').join('\n'));lastMerchant=p.merchant;for(const [k,v] of Object.entries(p))if(v&&!field(ef,k).value)field(ef,k).value=k==='merchant'?((state.learned||{})[v.toLowerCase()]||v):v;ocrInfo.textContent='Erneut geprüft. Bereits ausgefüllte Felder bleiben unverändert.'}finally{importing=false}});

async function cropCanvas(src,rect,rotation=0){
 const img=new Image();img.src=src;await img.decode();const w=img.naturalWidth,h=img.naturalHeight;
 const [l,t,r,b]=rect;const x=Math.floor(l*w),y=Math.floor(t*h),cw=Math.max(1,Math.ceil(r*w)-x),ch=Math.max(1,Math.ceil(b*h)-y);
 const scale=Math.min(1,2600/Math.max(cw,ch)),ww=Math.max(1,Math.round(cw*scale)),hh=Math.max(1,Math.round(ch*scale));
 const canvas=document.createElement('canvas'),swap=rotation%180!==0;canvas.width=swap?hh:ww;canvas.height=swap?ww:hh;const ctx=canvas.getContext('2d');ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(rotation*Math.PI/180);ctx.drawImage(img,x,y,cw,ch,-ww/2,-hh/2,ww,hh);return canvas.toDataURL('image/jpeg',.95);
}
async function autoCrop(src){
 const img=new Image();img.src=src;await img.decode();const s=Math.min(1,480/Math.max(img.naturalWidth,img.naturalHeight)),w=Math.round(img.naturalWidth*s),h=Math.round(img.naturalHeight*s);if(w<20||h<20)return null;
 const cv=document.createElement('canvas');cv.width=w;cv.height=h;const ctx=cv.getContext('2d');ctx.drawImage(img,0,0,w,h);const d=ctx.getImageData(0,0,w,h).data;
 const lum=i=>.299*d[i*4]+.587*d[i*4+1]+.114*d[i*4+2];let edge=[];for(let x=0;x<w;x++){edge.push(lum(x),lum((h-1)*w+x))}for(let y=0;y<h;y++){edge.push(lum(y*w),lum(y*w+w-1))}edge.sort((a,b)=>a-b);const bg=edge[Math.floor(edge.length*.75)];if(bg>175)return null;
 const threshold=Math.max(125,bg+38),seen=new Uint8Array(w*h),queue=new Int32Array(w*h);let best=null;
 for(let i=0;i<w*h;i++){if(seen[i]||lum(i)<threshold)continue;let head=0,tail=1;queue[0]=i;seen[i]=1;let l=w,t=h,r=0,b=0;while(head<tail){const j=queue[head++],x=j%w,y=Math.floor(j/w);l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);for(const k of [x>0?j-1:-1,x<w-1?j+1:-1,y>0?j-w:-1,y<h-1?j+w:-1])if(k>=0&&!seen[k]&&lum(k)>=threshold){seen[k]=1;queue[tail++]=k}}if(!best||tail>best.n)best={l,t,r,b,n:tail}}
 if(!best||best.n<w*h*.12||best.n/((best.r-best.l+1)*(best.b-best.t+1))<.55)return null;
 const pad=Math.ceil(Math.max(w,h)*.035);return cropCanvas(src,[Math.max(0,best.l-pad)/w,Math.max(0,best.t-pad)/h,Math.min(w,best.r+pad+1)/w,Math.min(h,best.b+pad+1)/h]);
}
function editCrop(a){
 const dialog=document.createElement('dialog');dialog.style.cssText='width:min(92vw,520px);max-height:90vh;overflow:auto;box-sizing:border-box';document.body.append(dialog);
 node('h3','Belegzuschnitt prüfen',dialog);const preview=document.createElement('img');preview.style.cssText='width:100%;max-height:38vh;object-fit:contain';dialog.append(preview);preview.src=a.crop||a.data;
 const controls=[];let rotation=0;for(const label of ['Links','Oben','Rechts','Unten']){const l=node('label',label,dialog),input=document.createElement('input');input.type='range';input.min=0;input.max=45;input.value=0;l.append(input);controls.push(input)}
 const rect=()=>[+controls[0].value/100,+controls[1].value/100,1-controls[2].value/100,1-controls[3].value/100];let seq=0;async function refresh(){const n=++seq;const data=await cropCanvas(a.data,rect(),rotation);if(n===seq)preview.src=data}
 controls.forEach(i=>i.oninput=()=>refresh().catch(e=>alert(e.message)));
 button('90° drehen',dialog,async()=>{rotation=(rotation+90)%360;await refresh()});button('Zuschnitt übernehmen',dialog,async()=>{a.crop=await cropCanvas(a.data,rect(),rotation);dialog.close();drawAttachments()});button('Original verwenden',dialog,()=>{delete a.crop;dialog.close();drawAttachments()});button('Abbrechen',dialog,()=>dialog.close());dialog.addEventListener('close',()=>dialog.remove());dialog.showModal();
}
