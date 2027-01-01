// English and Japanese defaults are our translations. When available, prefer the matching
// international game line by exact voice path (never by character or row order).
const translations=__TRANSLATIONS__;
const japanese=__JAPANESE__;
const catalogs=[
  'e8b0a8c403792d38aaf118874d50d2b023705a0c8f06b73c766ba878931ac271',
  'fc087cfdfe6adc1871dc11a052d26a56c69852c15938ae53c51d6074dae77ce0'
];
const official=new Map(),requested=new Set();
const tr=(zh,en,ja)=>options.language==='ja'?ja:options.language==='en'?en:zh;
function acceptCatalog(data){
  const table=data['\x00page-data']||[];
  const unpack=obj=>table[obj?.['\x00']]??obj;
  const voices=data.value.aux.voices.entries;
  const allowed=new Set([...anonLines,...soyoLines].map(row=>row[1]));
  for(const record of Object.values(voices)){
    for(const line of [record,...(record.lines||[])]){
      const path=unpack(line.sound)?.playableUrl?.split('?')[0];
      if(!path) continue;
      const url='https://haneoka.org'+path;
      if(!allowed.has(url)) continue;
      const texts=unpack(line.text);
      const entry=official.get(url)||{};
      for(const [lang,i] of [['ja',0],['en',1]]){
        const value=texts?.[i];
        if(typeof value==='string' && value.trim() && value.length<=500)
          entry[lang]=value.trim().replace(/Soyorin/g,'soyorin');
      }
      if(entry.en||entry.ja) official.set(url,entry);
    }
  }
}
async function fetchCatalog(key){
  if(requested.has(key))return;
  requested.add(key);
  const ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),12000);
  try{
    const r=await fetch('https://haneoka.org/entity-data/shared/'+key+'.json',
      {signal:ctrl.signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
    if(!r.ok) throw Error('catalog');
    acceptCatalog(await r.json());
  } catch(_){requested.delete(key)}
  finally{clearTimeout(timeout)}
}
function selectLanguage(){
  document.documentElement.lang=tr('zh-Hant','en','ja');
  if(options.language==='en'||options.language==='ja') catalogs.forEach(fetchCatalog);
}
function caption(text,url){
  const local=tr(null,translations,japanese);
  if(!local) return text;
  return official.get(url)?.[options.language]||local[url.split('/').pop()]||text;
}
