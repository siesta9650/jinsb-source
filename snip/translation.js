const targets=__TARGETS__;
const targetLanguage=()=>targets[pref('translateTarget')] || 'zh-TW';
const sourceLanguage=()=>targets[pref('translateSource')] || 'auto';
function visionLanguage(source,supported) {
  if (source==='auto') return null;
  const locale=({'zh-TW':'zh-Hant','zh-CN':'zh-Hans'})[source] || source;
  return supported.find(lang=>lang===locale || lang.startsWith(locale+'-'));
}
function oversizedOCR(rows) {
  return rows.length>800 || rows.reduce((n,r)=>n+r.text.length,0)>48000;
}
function translator() {
  const value=pref('translateEngine');
  return value==='Google Cloud'?'cloud':'google';
}
function googleOrigin(engine) {
  return engine==='cloud'?'https://translation.googleapis.com/language/translate/v2':
    'https://translate.googleapis.com/translate_a/single';
}

// Only the in-memory editor receives these OCR boxes and the small local
// color sample. Its network request is built separately from plain strings.
let googleID=0;
function googleCall(s,fn,args) {
  const payload=JSON.stringify(args).replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
  s.web.evaluateJavaScript_completionHandler_('window.'+fn+'('+payload+')',null);
}
function offerGoogle(s,rows,rect,image) {
  if (s.translator==='cloud' && !String(pref('googleCloudKey')||'').trim()) {
    resume(s,'請先在設定填寫 Cloud API Key');return;
  }
  if (oversizedOCR(rows)) {
    resume(s,'文字過多，請縮小選區');return;
  }
  try {
    const id=++googleID, w=rect[2], h=rect[3];
    const swatch=previewPNG(image,w,h,Math.min(1,320/w,1536/h,Math.sqrt(130000/(w*h))),600*1024);
    if (!stillEditing(s)) return;
    s.google={id,deadline:now()+6000,last:s.web.title(),image};
    if (s.bars) for (const group of s.bars.panels) setBarVisibility(group,false,s.reduced);
    googleCall(s,'offerGoogle',{id,rows,rect,swatch,targets,source:s.translateSource,target:targetLanguage(),cloud:s.translator==='cloud'});
  } catch (_) { stopGoogle(s,'無法開啟翻譯，請再試一次'); }
}
function stopGoogle(s,message='') {
  s.google=null;
  optional(s.web,'evaluateJavaScript:completionHandler:','window.stopGoogle()',null);
  if (session===s) resume(s,message);
}
function checkGoogle(s) {
  const g=s.google;
  if (now()>g.deadline) { stopGoogle(s,'翻譯逾時，請再試一次');return; }
  const title=s.web.title();
  if (!title || title===g.last) return;
  g.last=title;
  if (/:cancel$/.test(title)) { dismiss(s);return; }
  const cmd=/^Snip:\d+:google:(\d+):(ready|start|close|source:([a-zA-Z-]+))$/.exec(title);
  if (!cmd || Number(cmd[1])!==g.id) return;
  if (cmd[2]==='close') { stopGoogle(s);return; }
  if (cmd[2]==='ready') { g.deadline=Infinity;g.running=false;return; }
  if (g.running) return;
  if (translator()!==s.translator) { stopGoogle(s,'設定已變更，請重新截圖');return; }
  // Re-read the same frozen, masked crop locally. Neither OCR text nor
  // credentials travel in the page title, and switching never starts a POST.
  if (cmd[3]) {
    const source=cmd[3];
    if (source!=='auto' && !Object.values(targets).includes(source)) return;
    g.deadline=now()+12000;
    let rows,error;
    try {
      rows=recognize(g.image,true,source);
      if (oversizedOCR(rows)) error='文字過多，請縮小選區';
    } catch (_) { error='辨識失敗，請再試一次'; }
    if (s.google!==g || !stillEditing(s)) return;
    if (!error) s.translateSource=source;
    try { googleCall(s,'updateGoogleSource',{id:g.id,source,rows:error?[]:rows,error}); }
    catch (_) { stopGoogle(s,'無法開啟翻譯，請再試一次'); }
    return;
  }
  g.running=true;
  g.deadline=now()+50000;
  // Never embed credentials in the package, HTML, URL, page title or logs.
  const key=s.translator==='cloud'?String(pref('googleCloudKey')||'').trim():'';
  if (s.translator==='cloud' && !/^[A-Za-z0-9_-]+$/.test(key)) {
    stopGoogle(s,'請先在設定填寫 Cloud API Key');return;
  }
  try { googleCall(s,'runGoogle',{id:g.id,key}); }
  catch (_) { stopGoogle(s,'無法開啟翻譯，請再試一次'); }
}
