// A single validated GitHub archive per character, shared by all outfits and
// roles. A new build only invalidates the characters whose ZIP bytes changed.
const modelFiles=__MODEL_FILES__;
function cacheRequest(file,record){
  return new Promise(resolve=>{
    let db,tx,done=false;
    const finish=value=>{
      if(done) return;
      done=true;
      clearTimeout(timer);
      db?.close();
      resolve(value);
    };
    // A blocked database or full disk must never prevent a model from loading.
    const timer=setTimeout(()=>{
      try{tx?.abort()}catch(_){}
      finish(null);
    },3500);
    try {
      const open=indexedDB.open('ting.live2d.models',1);
      open.onerror=open.onblocked=()=>finish(null);
      open.onupgradeneeded=()=>open.result.createObjectStore('archives');
      open.onsuccess=()=>{
        db=open.result;
        if(done){db.close();return}
        db.onversionchange=()=>db.close();
        try{
          tx=db.transaction('archives',record?'readwrite':'readonly');
          const store=tx.objectStore('archives');
          const req=record?store.put(record,file):store.get(file);
          tx.oncomplete=()=>finish(req.result);
          tx.onabort=tx.onerror=()=>finish(null);
        }catch(_){finish(null)}
      };
    }catch(_){finish(null)}
  });
}
async function validModel(bytes,expected){
  if(!(bytes instanceof Uint8Array) || bytes.byteLength!==expected.size ||
     bytes[0]!==80 || bytes[1]!==75) return false;
  if(!globalThis.crypto?.subtle) return false;
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')===expected.sha;
}
async function modelBytes(file,notify){
  if(!Object.prototype.hasOwnProperty.call(modelFiles,file)) throw Error('download');
  const expected=modelFiles[file];
  const saved=await cacheRequest(file);
  if(saved?.sha===expected.sha && await validModel(saved.bytes,expected).catch(()=>false)){
    notify(1,1,true);
    return saved.bytes;
  }
  notify(0,0,false);
  const bytes=await downloadModel(file,notify);
  if(bytes.length!==expected.size) throw Error('zip-size');
  if(globalThis.crypto?.subtle){
    if(!await validModel(bytes,expected)) throw Error('zip-integrity');
    await cacheRequest(file,{sha:expected.sha,bytes});
  }
  return bytes;
}
