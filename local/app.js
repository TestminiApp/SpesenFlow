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
const reset=()=>{editing=null;ef.reset();field(ef,'date').value=today()};
const loadProfile=()=>Object.keys(state.profile).forEach(k=>{if(field(pf,k))field(pf,k).value=state.profile[k]});
const fileData=f=>new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.readAsDataURL(f)});
function render(){
 const m=month(),closed=state.closed[m],p=closed?.profile||state.profile,rows=state.receipts.filter(r=>r.date.slice(0,7)===m).sort((a,b)=>a.date.localeCompare(b.date));
 $('heading').textContent='Monatsabrechnung '+m+(closed?' · abgeschlossen':' · Entwurf');
 $('person').textContent=[p.name,p.bank,p.iban].filter(Boolean).join(' · ');
 $('total').textContent=money(rows.reduce((s,r)=>s+r.cents,0))+' · '+rows.length+' Belege';
 $('receipts').replaceChildren();$('originals').replaceChildren();$('close').disabled=!!closed;
 rows.forEach((r,i)=>{const a=node('article','',$('receipts'));node('strong',(i+1)+'. '+r.date+' · '+r.merchant+' · '+money(r.cents),a);node('p',[r.description,r.project].filter(Boolean).join(' · '),a);
 if(!closed){button('Bearbeiten',a,()=>{editing=r.id;for(const k of ['date','merchant','description','project'])field(ef,k).value=r[k];field(ef,'amount').value=(r.cents/100).toFixed(2);ef.scrollIntoView()});button('Löschen',a,async()=>{if(confirm('Beleg löschen?')){await save({...state,receipts:state.receipts.filter(x=>x.id!==r.id)});reset();render()}})}
 const o=node('article','',$('originals'));o.className='original';node('h3','Originalbeleg '+(i+1),o);const img=document.createElement('img');img.src=r.photo;img.alt='Beleg '+(i+1);o.append(img);
 });
}
pf.onsubmit=run(async()=>{await save({...state,profile:formData(pf)});render();status('Profil gespeichert')});
ef.onsubmit=run(async()=>{const v=formData(ef),old=state.receipts.find(r=>r.id===editing),f=$('photo').files[0],cents=Math.round(Number(v.amount)*100);if(!Number.isSafeInteger(cents)||cents<=0)throw Error('Ungültiger Betrag');if(state.closed[v.date.slice(0,7)]||old&&state.closed[old.date.slice(0,7)])throw Error('Monat abgeschlossen');if(!f&&!old)throw Error('Bitte Belegfoto auswählen');if(f&&(!f.type.startsWith('image/')||f.size>30*1024*1024))throw Error('Bildformat oder Dateigröße nicht unterstützt');if(state.receipts.some(r=>r.id!==editing&&r.date===v.date&&r.cents===cents&&r.merchant.trim().toLowerCase()===v.merchant.trim().toLowerCase())&&!confirm('Möglicher doppelter Beleg. Trotzdem speichern?'))return;
 const photo=f?await fileData(f):old.photo;const r={id:editing||crypto.randomUUID(),date:v.date,merchant:v.merchant.trim(),cents,description:v.description,project:v.project,photo};await save({...state,receipts:[...state.receipts.filter(x=>x.id!==r.id),r]});$('month').value=v.date.slice(0,7);reset();render();status('Beleg gespeichert')});
$('cancel').onclick=reset;$('month').onchange=render;$('print').onclick=()=>window.print();
$('close').onclick=run(async()=>{const m=month();if(!state.profile.name.trim())throw Error('Bitte Profil ergänzen');if(!state.receipts.some(r=>r.date.slice(0,7)===m))throw Error('Keine Belege');if(!state.closed[m]&&confirm('Monat endgültig abschließen? Danach keine Änderungen. PDF separat versenden.')){await save({...state,closed:{...state.closed,[m]:{profile:{...state.profile},at:new Date().toISOString()}}});reset();render()}});
const bytes=s=>new TextEncoder().encode(s), b64=a=>{let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s)},unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function key(p,s){const k=await crypto.subtle.importKey('raw',bytes(p),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt:s,iterations:600000,hash:'SHA-256'},k,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
$('backup').onclick=run(async()=>{const p=prompt('Backup-Passwort (mindestens 12 Zeichen):');if(!p)return;if(p.length<12||prompt('Passwort wiederholen:')!==p)throw Error('Passwort zu kurz oder nicht identisch');const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(p,salt),bytes(JSON.stringify(state)));const blob=new Blob([JSON.stringify({version:1,salt:b64(salt),iv:b64(iv),data:b64(new Uint8Array(cipher))})],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='spesenflow-'+today()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);status('Backup exportiert. Datei sicher aufbewahren.')});
function valid(s){return s&&s.profile&&['name','bank','iban'].every(k=>typeof s.profile[k]==='string')&&Array.isArray(s.receipts)&&s.closed&&typeof s.closed==='object'&&s.receipts.every(r=>typeof r.id==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(r.date)&&Number.isSafeInteger(r.cents)&&r.cents>0&&['merchant','description','project'].every(k=>typeof r[k]==='string')&&/^data:image\//.test(r.photo))&&Object.values(s.closed).every(c=>c&&c.profile&&['name','bank','iban'].every(k=>typeof c.profile[k]==='string'))}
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
 return {date:iso,amount,merchant};
}
async function loadOCR(){if(!window.Tesseract){await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';s.onload=resolve;s.onerror=()=>reject(Error('OCR-Komponenten konnten nicht geladen werden'));document.head.append(s)})}
 if(!ocrWorker)ocrWorker=await Tesseract.createWorker('deu+eng',1,{workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js',corePath:'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1',langPath:'https://tessdata.projectnaptha.com/4.0.0',logger:m=>{if(m.status==='recognizing text')ocrInfo.textContent='Beleg wird gelesen: '+Math.round(m.progress*100)+' %'}});
 return ocrWorker;
}
$('photo').addEventListener('change',()=>{const file=$('photo').files[0],seq=++ocrSeq;if(!file)return;const initial=Object.fromEntries(['date','merchant','amount'].map(k=>[k,field(ef,k).value]));ocrInfo.textContent='Texterkennung wird vorbereitet …';
 ocrQueue=ocrQueue.catch(()=>{}).then(async()=>{if(seq!==ocrSeq)return;try{const worker=await loadOCR();const prepared=await prepareReceipt(file); const result=await worker.recognize(prepared);if(seq!==ocrSeq||$('photo').files[0]!==file)return;const values=parseReceipt(result.data.text);for(const [k,v] of Object.entries(values)){const input=field(ef,k);if(v&&input.value===initial[k]&&(!editing||!initial[k]))input.value=v}ocrInfo.textContent='Erkennung abgeschlossen. Händler, Datum und Betrag bitte kontrollieren.'}catch(e){if(seq===ocrSeq)ocrInfo.textContent='Erkennung nicht verfügbar. Bitte Daten manuell eingeben.';if(ocrWorker){try{await ocrWorker.terminate()}catch{}ocrWorker=null}}});
});
ef.addEventListener('reset',()=>{ocrSeq++;ocrInfo.textContent=''});

async function prepareReceipt(file){
 const url=URL.createObjectURL(file);
 try{const img=new Image();img.src=url;await img.decode();const scale=Math.min(1,2200/Math.max(img.width,img.height));const canvas=document.createElement('canvas');canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0,canvas.width,canvas.height);const d=ctx.getImageData(0,0,canvas.width,canvas.height),a=d.data;const hist=new Uint32Array(256);for(let i=0;i<a.length;i+=4){const g=Math.round(.299*a[i]+.587*a[i+1]+.114*a[i+2]);hist[g]++;a[i]=a[i+1]=a[i+2]=g}let lo=0,hi=255,n=0;while(lo<255&&(n+=hist[lo])<canvas.width*canvas.height*.03)lo++;n=0;while(hi>lo&&(n+=hist[hi])<canvas.width*canvas.height*.03)hi--;for(let i=0;i<a.length;i+=4){const g=Math.max(0,Math.min(255,(a[i]-lo)*255/Math.max(1,hi-lo)));a[i]=a[i+1]=a[i+2]=g}ctx.putImageData(d,0,0);return await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Bildaufbereitung fehlgeschlagen')),'image/png'))}finally{URL.revokeObjectURL(url)}
}
