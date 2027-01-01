// English defaults are our translations. When available, prefer the matching
// international game line by exact voice path (never by character or row order).
const translations=__TRANSLATIONS__;
const catalogs=[
  'e8b0a8c403792d38aaf118874d50d2b023705a0c8f06b73c766ba878931ac271',
  'fc087cfdfe6adc1871dc11a052d26a56c69852c15938ae53c51d6074dae77ce0'
];
const official=new Map(),requested=new Set();
const tr=(zh,en)=>options.english?en:zh;
function acceptCatalog(data){
  const table=data['\x00page-data']||[];
  const unpack=obj=>table[obj?.['\x00']]??obj;
  const voices=data.value.aux.voices.entries;
  const allowed=new Set([...anonLines,...soyoLines].map(row=>row[1]));
  for(const record of Object.values(voices)){
    for(const line of [record,...(record.lines||[])]){
      const path=unpack(line.sound)?.playableUrl?.split('?')[0];
      const en=unpack(line.text)?.[1];
      if(!path||typeof en!=='string'||!en.trim()||en.length>500) continue;
      const url='https://haneoka.org'+path;
      if(allowed.has(url)) official.set(url,en.trim().replace(/Soyorin/g,'soyorin'));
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
  document.documentElement.lang=tr('zh-Hant','en');
  if(options.english) catalogs.forEach(fetchCatalog);
}
function caption(text,url){
  if(!options.english) return text;
  return official.get(url)||translations[url.split('/').pop()]||text;
}
