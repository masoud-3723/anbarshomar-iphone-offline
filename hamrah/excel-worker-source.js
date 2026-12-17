'use strict';
const COMPANY={1:'بسپار شیمی',2:'سپید شیمی'},MAX_QTY=9000000000000;
const en=s=>String(s??'').replace(/[۰-۹]/g,c=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c));
const norm=s=>en(s).replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/[\u200c\u200e\u200f\u061c]/g,' ').replace(/\s+/g,' ').trim().toLowerCase();
const ident=s=>en(s).replace(/[\u200c\u200e\u200f\u061c\s]/g,'');
const numberFormat=new Intl.NumberFormat('fa-IR',{maximumFractionDigits:3});const fmt=n=>numberFormat.format(n);
function uid(){if(crypto.randomUUID)return crypto.randomUUID();return Array.from(crypto.getRandomValues(new Uint8Array(24)),n=>n.toString(16).padStart(2,'0')).join('');}
function cellText(cell,isIdentifier=false){let v=cell?.value;if(v&&typeof v==='object')v=v.result??v.text??(v.richText?v.richText.map(x=>x.text).join(''):'');if(v===null||v===undefined)return '';if(isIdentifier&&typeof v==='number'){if(!Number.isSafeInteger(v))throw Error('کد یا تگ عددی نامعتبر است؛ ستون مربوطه را در اکسل به متن تبدیل کنید.');const f=(cell.numFmt||'').trim();if(/^0{2,}$/.test(f))return String(v).padStart(f.length,'0');}return String(v).replace(/[\u200e\u200f\u202a-\u202e\ufeff]/g,'').trim();}
function headingScore(x,kind){const s=norm(x).replace(/[\s_:()-]/g,'');const names={name:['نامکالا','عنوانکالا','شرحکالا','ناممحصول','شرحمحصول','نام','عنوان','شرح','itemname','productname','description'],code:['کدکالا','کدمحصول','کد','شناسهکالا','itemcode','productcode','sku'],tag:['شمارهتگ','تگ','شمارهبرچسب','tag','tagno'],stock:['مانده(اصلی)','مانده‌اصلی','ماندهاصلی','موجودیسیستم','موجودی','موجودیانبار','مانده','stock','systemstock','balance']};if(names[kind].includes(s))return 20;return names[kind].some(n=>n.length>=5&&s.includes(n))?10:0;}
function guessSheet(book){let best=null;for(const ws of book.worksheets)for(let r=1;r<=Math.min(25,ws.rowCount);r++){const guess=guessColumns(ws,r),score=Object.entries(guess).reduce((n,[kind,c])=>n+(c?headingScore(cellText(ws.getRow(r).getCell(c)),kind):0),0);if(guess.name&&(!best||score>best.score))best={sheetId:ws.id,headerRow:r,...guess,score};}return best||{sheetId:book.worksheets[0]?.id,headerRow:1,name:1,code:null,tag:null,stock:null};}
function guessColumns(ws,r){const out={};for(const kind of ['name','code','tag','stock']){let best=0,col=null,ambiguous=false;for(let c=1;c<=Math.min(ws.columnCount,100);c++){const s=headingScore(cellText(ws.getRow(r).getCell(c)),kind);if(s>best){best=s;col=c;ambiguous=false;}else if(s&&s===best)ambiguous=true;}out[kind]=ambiguous?null:col;}return out;}
function parseProducts(ws,mapping){const out=[],seen=new Map();ws.eachRow({includeEmpty:false},(row,r)=>{if(r<=mapping.headerRow)return;const name=cellText(row.getCell(mapping.name)),code=mapping.code?cellText(row.getCell(mapping.code),true):'',tag=mapping.tag?cellText(row.getCell(mapping.tag),true):'';if(!name&&!code&&!tag)return;if(!name)throw Error(`نام کالا در ردیف ${r} خالی است؛ هیچ کالایی وارد نشد.`);if(name.length>500||code.length>100||tag.length>100)throw Error(`متن ردیف ${r} بیش از حد طولانی است.`);const key=tag?'t:'+ident(tag):code?'c:'+norm(code):'n:'+norm(name);if(seen.has(key))throw Error(`شناسهٔ تکراری در ردیف‌های ${seen.get(key)} و ${r}. برای هر ردیف، تگ یکتا یا کد یکتا لازم است.`);seen.set(key,r);out.push({id:uid(),key,name,code,tag,stock:mapping.stock?cellText(row.getCell(mapping.stock)):'',sourceRow:r});if(out.length>95000)throw Error('حداکثر ۹۵٬۰۰۰ ردیف کالا مجاز است.');});if(!out.length)throw Error('کالایی در ستون‌های انتخاب‌شده پیدا نشد.');return out;}

// Fallback ZIP+XML & CSV reader for non-standard ERP .xlsx or .csv files
function xmlUnesc(s){return s.replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&#x([0-9a-fA-F]+);/g,(_,h)=>String.fromCodePoint(parseInt(h,16))).replace(/&#(\d+);/g,(_,d)=>String.fromCodePoint(parseInt(d,10)));}
function colNum(ref){let n=0;for(let i=0;i<ref.length;i++){const c=ref.charCodeAt(i);if(c>=65&&c<=90)n=n*26+(c-64);else if(c>=97&&c<=122)n=n*26+(c-96);else break;}return n;}
function getAttr(attrs,name){const m=new RegExp('(?:^|\\s)(?:[a-zA-Z0-9_-]+:)?'+name+'\\s*=\\s*"([^"]*)"').exec(attrs)||new RegExp("(?:^|\\s)(?:[a-zA-Z0-9_-]+:)?"+name+"\\s*=\\s*'([^']*)'").exec(attrs);return m?xmlUnesc(m[1]):'';}
async function readZipEntries(buffer){
 const u8=new Uint8Array(buffer),dv=new DataView(u8.buffer,u8.byteOffset,u8.byteLength);
 let eocd=-1;for(let i=u8.length-22;i>=Math.max(0,u8.length-65558);i--)if(dv.getUint32(i,true)===0x06054b50){eocd=i;break;}
 if(eocd<0)throw Error('فایل اکسل معتبر نیست.');
 const cdOff=dv.getUint32(eocd+16,true),cdLen=dv.getUint32(eocd+12,true),entries=new Map();
 for(let p=cdOff;p<cdOff+cdLen;){
  if(dv.getUint32(p,true)!==0x02014b50)break;
  const method=dv.getUint16(p+10,true),compSize=dv.getUint32(p+20,true),nameLen=dv.getUint16(p+28,true),extraLen=dv.getUint16(p+30,true),cmtLen=dv.getUint16(p+32,true),lhOff=dv.getUint32(p+42,true);
  const name=new TextDecoder().decode(u8.subarray(p+46,p+46+nameLen));
  entries.set(name,{method,compSize,lhOff});p+=46+nameLen+extraLen+cmtLen;
 }
 async function readText(name){
  const e=entries.get(name)||[...entries.entries()].find(([k])=>k.toLowerCase()===name.toLowerCase())?.[1];
  if(!e)return null;
  const lh=e.lhOff,fnLen=dv.getUint16(lh+26,true),exLen=dv.getUint16(lh+28,true),start=lh+30+fnLen+exLen,slice=u8.subarray(start,start+e.compSize);
  let out;
  if(e.method===0)out=slice;
  else if(e.method===8){const ds=new DecompressionStream('deflate-raw');const w=ds.writable.getWriter();w.write(slice);w.close();out=new Uint8Array(await new Response(ds.readable).arrayBuffer());}
  else throw Error('روش فشرده‌سازی فایل اکسل پشتیبانی نمی‌شود.');
  return new TextDecoder('utf-8').decode(out);
 }
 return {entries,readText};
}
function makeFallbackSheet(name,id,rowsMap,maxCol){
 return {
  id,name,columnCount:maxCol,
  get rowCount(){let m=0;for(const k of rowsMap.keys())if(k>m)m=k;return m;},
  getRow(r){const map=rowsMap.get(r)||new Map();return {getCell(c){return map.get(c)||{value:null,numFmt:''};}};},
  eachRow(opts,fn){if(typeof opts==='function'){fn=opts;opts={};}const keys=[...rowsMap.keys()].sort((a,b)=>a-b);for(const r of keys){const map=rowsMap.get(r);if(opts?.includeEmpty===false&&(!map||!map.size))continue;fn({getCell(c){return map.get(c)||{value:null,numFmt:''};}},r);}}
 };
}
async function loadFallbackXlsx(bytes){
 const zip=await readZipEntries(bytes);
 const wbXml=await zip.readText('xl/workbook.xml');if(!wbXml)throw Error('ساختار workbook در فایل اکسل پیدا نشد.');
 const relsXml=await zip.readText('xl/_rels/workbook.xml.rels')||'';
 const rels={};for(const m of relsXml.matchAll(/<(?:\w+:)?Relationship\b([^>]*?)\/?>/g)){const id=getAttr(m[1],'Id'),tgt=getAttr(m[1],'Target');if(id&&tgt)rels[id]=tgt.replace(/^\/+/,'').replace(/^xl\//,'');}
 const ssXml=await zip.readText('xl/sharedStrings.xml');
 const strings=[];if(ssXml){for(const si of ssXml.matchAll(/<(?:\w+:)?si\b[^>]*>([\s\S]*?)<\/(?:\w+:)?si>/g)){let txt='';for(const t of si[1].matchAll(/<(?:\w+:)?t\b[^>]*>([\s\S]*?)<\/(?:\w+:)?t>/g))txt+=xmlUnesc(t[1]);strings.push(txt);}}
 const sheets=[];let idx=1;
 for(const sm of wbXml.matchAll(/<(?:\w+:)?sheet\b([^>]*?)\/?>/g)){
  const name=getAttr(sm[1],'name')||('Sheet'+idx),id=Number(getAttr(sm[1],'sheetId'))||idx;
  let rid='';for(const a of sm[1].matchAll(/(?:\w+:)?id\s*=\s*"([^"]*)"/g))rid=a[1];
  const target=rels[rid]?('xl/'+rels[rid]):('xl/worksheets/sheet'+idx+'.xml');
  idx++;
  const wsXml=await zip.readText(target);if(!wsXml)continue;
  const rowsMap=new Map();let maxCol=1;
  for(const rm of wsXml.matchAll(/<(?:\w+:)?row\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?row>/g)){
   const rn=Number(getAttr(rm[1],'r'));if(!rn)continue;
   const rowCells=new Map();
   for(const cm of rm[2].matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)){
    const cRef=getAttr(cm[1],'r'),col=colNum(cRef);if(!col)continue;
    if(col>maxCol)maxCol=col;
    const t=getAttr(cm[1],'t'),body=cm[2]||'';let val=null;
    if(t==='inlineStr'){let txt='';for(const tm of body.matchAll(/<(?:\w+:)?t\b[^>]*>([\s\S]*?)<\/(?:\w+:)?t>/g))txt+=xmlUnesc(tm[1]);val=txt;}
    else{const vm=/<(?:\w+:)?v\b[^>]*>([\s\S]*?)<\/(?:\w+:)?v>/.exec(body);if(vm){const raw=xmlUnesc(vm[1]);if(t==='s')val=strings[Number(raw)]??'';else if(t==='str'||t==='e')val=raw;else if(t==='b')val=raw==='1'?'TRUE':'FALSE';else val=raw;}}
    if(val!==null&&val!=='')rowCells.set(col,{value:val,numFmt:''});
   }
   if(rowCells.size)rowsMap.set(rn,rowCells);
  }
  sheets.push(makeFallbackSheet(name,id,rowsMap,maxCol));
 }
 if(!sheets.length)throw Error('فایل اکسل برگه‌ای ندارد.');
 return {worksheets:sheets,getWorksheet:id=>sheets.find(s=>s.id===id)};
}
function loadCsvBook(bytes,fileName){
 const u8=new Uint8Array(bytes);
 let text=new TextDecoder('utf-8',{fatal:false}).decode(u8);
 if(text.includes('\ufffd')){try{text=new TextDecoder('windows-1256').decode(u8);}catch{}}
 if(text.charCodeAt(0)===0xFEFF)text=text.slice(1);
 const first=text.split(/\r?\n/,1)[0]||'';
 const sep=(first.match(/;/g)||[]).length>(first.match(/,/g)||[]).length?';':(first.match(/\t/g)||[]).length>(first.match(/,/g)||[]).length?'\t':',';
 const rowsMap=new Map();let maxCol=1,rn=0;
 for(const line of text.split(/\r?\n/)){
  if(!line.trim())continue;rn++;
  const cols=[];let cur='',inQ=false;
  for(let i=0;i<line.length;i++){const ch=line[i];if(ch==='"'){if(inQ&&line[i+1]==='"'){cur+='"';i++;}else inQ=!inQ;}else if(ch===sep&&!inQ){cols.push(cur.trim());cur='';}else cur+=ch;}
  cols.push(cur.trim());
  if(cols.length>maxCol)maxCol=cols.length;
  const map=new Map();cols.forEach((v,i)=>{if(v!=='')map.set(i+1,{value:v,numFmt:''});});
  if(map.size)rowsMap.set(rn,map);
 }
 if(!rowsMap.size)throw Error('فایل CSV خالی است.');
 const ws=makeFallbackSheet(fileName.replace(/\.[^.]+$/,'')||'CSV',1,rowsMap,maxCol);
 return {worksheets:[ws],getWorksheet:id=>id===1?ws:null};
}
async function loadBook(bytes,fileName=''){
 if(/\.csv$/i.test(fileName))return loadCsvBook(bytes,fileName);
 if(self.ExcelJS){
  try{const book=new ExcelJS.Workbook();await book.xlsx.load(bytes);if(book.worksheets?.length)return book;}catch(e){}
 }
 return await loadFallbackXlsx(bytes);
}

function bytes64(buffer){const b=new Uint8Array(buffer);let s='';for(let i=0;i<b.length;i+=32768)s+=String.fromCharCode(...b.subarray(i,i+32768));return btoa(s);}
function from64(s){const b=atob(s),a=new Uint8Array(b.length);for(let i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return a.buffer;}
async function buildExcel(s){let book=new ExcelJS.Workbook(),ws,m,products=s.products;if(s.raw&&!/\.csv$/i.test(s.raw.fileName||'')){try{await book.xlsx.load(s.raw.bytes);m={...s.raw.mapping};ws=book.getWorksheet(m.sheetId);}catch(e){ws=null;}}if(!ws){book=new ExcelJS.Workbook();ws=book.addWorksheet('شمارش انبار');ws.addRow(['شماره تگ','کد کالا','نام کالا','موجودی سیستم']);m={name:3,code:2,tag:1,stock:4,headerRow:1,sheetId:ws.id};products=products.map(x=>({...x,sourceRow:null}));}
 const addedIdentifiers=[];for(const [key,title] of [['code','کد کالا'],['tag','شماره تگ']])if(!m[key]&&s.products.some(p=>p[key])){m[key]=ws.columnCount+1;ws.getRow(m.headerRow).getCell(m[key]).value=title;addedIdentifiers.push(key);}for(const p of products)if(p.sourceRow)for(const key of addedIdentifiers)ws.getRow(p.sourceRow).getCell(m[key]).value=p[key];
 const countCols=[];let last=ws.columnCount;for(let r=1;r<=3;r++){let found=null;for(let c=1;c<=ws.columnCount;c++){if(norm(cellText(ws.getRow(m.headerRow).getCell(c)))===`شمارش ${r}`){found=c;break;}}countCols.push(found||++last);const h=ws.getRow(m.headerRow).getCell(countCols[r-1]);h.value=`شمارش ${fmt(r)}`;h.font={...h.font,bold:true,color:{argb:'FF125C82'}};ws.getColumn(countCols[r-1]).numFmt='#,##0.###';ws.getColumn(countCols[r-1]).width=17;}
 const totals=new Map();for(const e of s.entries){const key=e.productId+'|'+e.round,prev=totals.get(key)||0,n=prev+e.qtyMilli;if(!Number.isSafeInteger(n)||n>MAX_QTY)throw Error('جمع نامعتبر در ثبت‌ها وجود دارد.');totals.set(key,n);}
 const ordered=[...products].sort((a,b)=>(a.sourceRow||1e9)-(b.sourceRow||1e9)||a.name.localeCompare(b.name,'fa'));let append=ws.rowCount+1;const outputRows=[];for(const p of ordered){const r=p.sourceRow||append++;if(!p.sourceRow){const row=ws.getRow(r);row.getCell(m.name).value=p.name;if(m.code)row.getCell(m.code).value=p.code;if(m.tag)row.getCell(m.tag).value=p.tag;if(m.stock)row.getCell(m.stock).value=p.stock||'';}for(let round=1;round<=3;round++){const key=p.id+'|'+round;ws.getRow(r).getCell(countCols[round-1]).value=totals.has(key)?totals.get(key)/1000:null;}outputRows.push({product:p,row:r});}
 let detailsName='ریز شمارش‌ها',index=2;while(book.getWorksheet(detailsName))detailsName='ریز شمارش‌ها '+index++;const detail=book.addWorksheet(detailsName),productMap=new Map(products.map(p=>[p.id,p]));detail.views=[{rightToLeft:true}];detail.addRow(['شناسه ثبت','کد کالا','شماره تگ','نام کالا','نوبت','تعداد','شمارشگر اولیه','زمان ثبت','شماره ویرایش','آخرین اصلاح','سوابق اصلاح','شناسه گوشی','وضعیت ارسال']);for(const e of [...s.entries].sort((a,b)=>a.createdAt.localeCompare(b.createdAt))){const p=productMap.get(e.productId);if(!p)throw Error('یک ثبت به کالای ناموجود متصل است.');detail.addRow([e.id,p.code,p.tag,p.name,e.round,e.qtyMilli/1000,e.operator,e.createdAt,e.revision,e.updatedAt||'',(e.changes||[]).map(c=>`${c.at} | ${c.by} | ${c.from/1000} → ${c.to/1000}`).join('\n'),e.deviceId||'',e.syncedRevision===e.revision?'ارسال شده':'روی گوشی']);}detail.getRow(1).font={bold:true};detail.getColumn(4).width=55;detail.getColumn(2).width=24;detail.getColumn(3).width=18;detail.getColumn(6).numFmt='#,##0.###';
 const buffer=await book.xlsx.writeBuffer(),verify=new ExcelJS.Workbook();await verify.xlsx.load(buffer);const check=verify.getWorksheet(ws.id);for(const {product:p,row}of outputRows){if(m.code&&cellText(check.getRow(row).getCell(m.code),true)!==p.code)throw Error('کنترل کد کالا در خروجی موفق نبود.');if(m.tag&&cellText(check.getRow(row).getCell(m.tag),true)!==p.tag)throw Error('کنترل تگ کالا در خروجی موفق نبود.');for(let round=1;round<=3;round++){const actual=check.getRow(row).getCell(countCols[round-1]).value,key=p.id+'|'+round;if(totals.has(key)?Math.round(Number(actual)*1000)!==totals.get(key):actual!==null)throw Error('تعداد خروجی با ثبت‌های گوشی تطابق ندارد.');}}if(verify.getWorksheet(detailsName).rowCount!==s.entries.length+1)throw Error('ریز شمارش‌های خروجی کامل نیست.');return buffer;}
async function checksum(data){const text=JSON.stringify(data);if(!crypto.subtle)return CryptoJS.SHA256(text).toString(CryptoJS.enc.Hex);const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');}

let staged=null,queue=Promise.resolve();
function excel(){if(!self.ExcelJS)throw Error('بخش اکسل این نسخه کامل نیست؛ با اینترنت برنامه را به‌روزرسانی کنید.');}
function preview(mapping){const ws=staged.book.getWorksheet(mapping.sheetId);if(!ws)throw Error('برگه پیدا نشد.');return {mapping,sheets:staged.book.worksheets.map(w=>({id:w.id,name:w.name})),headings:Array.from({length:Math.min(ws.columnCount,100)},(_,i)=>cellText(ws.getRow(mapping.headerRow).getCell(i+1))),rows:Array.from({length:Math.max(0,Math.min(5,ws.rowCount-mapping.headerRow+1))},(_,i)=>Array.from({length:Math.min(6,ws.columnCount)},(_,c)=>cellText(ws.getRow(mapping.headerRow+i).getCell(c+1))))};}
async function task(type,data){
 if(type==='pin')return CryptoJS.PBKDF2(data.pin,CryptoJS.enc.Utf8.parse(data.salt),{keySize:8,iterations:250000,hasher:CryptoJS.algo.SHA256}).toString(CryptoJS.enc.Base64);
 if(type==='packetEncode'){const wrapped={data,sha256:await checksum(data)};return new TextEncoder().encode(JSON.stringify(wrapped)).buffer;}
 if(type==='packetDecode'){const wrapped=JSON.parse(new TextDecoder().decode(data));if(!wrapped.sha256||wrapped.sha256!==await checksum(wrapped.data))throw Error('فایل تبادل ناقص یا تغییرکرده است.');return wrapped.data;}
 if(type==='ping'){excel();return {ready:true,version:'3.6'};}
 if(type==='inspect'){const book=await loadBook(data.bytes,data.fileName);staged={book,bytes:data.bytes,fileName:data.fileName};return preview(guessSheet(book));}
 if(type==='preview'){if(!staged)throw Error('فایل را دوباره انتخاب کنید.');const ws=staged.book.getWorksheet(data.sheetId);return preview({...data,...guessColumns(ws,data.headerRow)});}
 if(type==='parseReference'){
  if(!staged)throw Error('فایل مرجع را دوباره انتخاب کنید.');if(!data.code||!data.name)throw Error('ستون کد و نام کالا برای فایل مرجع الزامی است.');
  const rows=parseProducts(staged.book.getWorksheet(data.sheetId),data),seen=new Set();
  const products=rows.map(p=>{if(!p.code)throw Error('کد کالا در ردیف '+p.sourceRow+' خالی است.');if(p.name.length>250)throw Error('نام کالا در ردیف '+p.sourceRow+' بیش از ۲۵۰ نویسه است.');const key='c:'+norm(p.code);if(seen.has(key))throw Error('کد تکراری در فایل مرجع: '+p.code);seen.add(key);return {...p,id:key,key,stock:'',sourceRow:null};});
  return {products,fileName:staged.fileName};
 }
 if(type==='parseStock'){
  if(!staged)throw Error('فایل مرور تعدادی را دوباره انتخاب کنید.');
  if(!data.code||!data.stock)throw Error('ستون کد کالا و مانده (اصلی) الزامی است.');
  const ws=staged.book.getWorksheet(data.sheetId);if(!ws)throw Error('برگه پیدا نشد.');
  const items=[],seen=new Set();let dupCount=0;
  ws.eachRow({includeEmpty:false},(row,r)=>{
   if(r<=data.headerRow)return;
   const code=cellText(row.getCell(data.code),true);
   if(!code)return;
   const rawStock=cellText(row.getCell(data.stock));
   const s=en(rawStock).replace(/٫/g,'.').replace(/[٬,\s]/g,'').trim();
   let stock='';
   if(s){const n=Number(s);if(Number.isFinite(n))stock=Number.isInteger(n)?String(n):String(Number(n.toFixed(3)));}
   const k=norm(code);
   if(seen.has(k))dupCount++;
   seen.set(k);
   items.push({code,key:k,stock});
  });
  return {items,dupCount,fileName:staged.fileName};
 }
 if(type==='parse'){if(!staged)throw Error('فایل را دوباره انتخاب کنید.');const products=parseProducts(staged.book.getWorksheet(data.sheetId),data);for(const p of products)p.id=p.key;return {products,raw:{bytes:staged.bytes,fileName:staged.fileName,mapping:data,importedAt:new Date().toISOString()}};}
 if(type==='export'){staged=null;excel();const result=await buildExcel(data);return new Uint8Array(result).buffer;}
 throw Error('عملیات ناشناخته است.');
}
self.onmessage=event=>{const {id,type,data}=event.data;queue=queue.then(async()=>{try{const result=await task(type,data),transfer=[];if(result instanceof ArrayBuffer)transfer.push(result);self.postMessage({id,result},transfer);}catch(e){self.postMessage({id,error:e.message||String(e)});}});};
