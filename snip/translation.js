const targets=__TARGETS__;
// Without a choice, translate into the language of the iPhone.
function targetLanguage() {
  const chosen=targets[pref('translateTarget')];
  if (chosen) return chosen;
  const system=optional(cls('NSLocale'),'preferredLanguages');
  const first=String(system && system[0] || 'zh-TW');
  if (/^zh/i.test(first)) return /Hans|[-_](CN|SG)\b/i.test(first)?'zh-CN':'zh-TW';
  const code=first.split(/[-_]/)[0];
  return Object.values(targets).includes(code)?code:'en';
}
function translator() {
  const value=pref('translateEngine');
  return value==='Apple'?'apple':value==='Apple, then Google'?'both':value==='DeepL'?'deepl':value==='Google Cloud'?'cloud':'google';
}
function googleOrigin(engine) {
  if (engine==='deepl' || engine==='apple') return "'none'";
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
  const deepl=s.translator==='deepl';
  if (deepl && !String(pref('deeplKey')||'').trim()) {
    resume(s,'請先在設定填寫 DeepL API Key');return;
  }
  if (s.translator==='cloud' && !String(pref('googleCloudKey')||'').trim()) {
    resume(s,'請先在設定填寫 Cloud API Key');return;
  }
  if (rows.length>800 || rows.reduce((n,r)=>n+r.text.length,0)>48000) {
    resume(s,'文字過多，請縮小選區');return;
  }
  try {
    const plan=translationPlan(rows,rect,deepl);
    if (!plan) { resume(s,'文字過多，請縮小選區');return; }
    if (!plan.batches.length) { resume(s,'找不到可翻譯的文字');return; }
    const id=++googleID, w=rect[2], h=rect[3];
    const swatch=previewPNG(image,w,h,Math.min(1,320/w,1536/h,Math.sqrt(130000/(w*h))),600*1024);
    if (!stillEditing(s)) return;
    const ask=!!(pref('askTranslateTarget')??true);
    s.google={id,deadline:now()+6000,last:s.web.title(),plan,ask};
    if (s.bars) for (const group of s.bars.panels) setBarVisibility(group,false,s.reduced);
    googleCall(s,'offerGoogle',{id,rows,rect,swatch,targets,target:targetLanguage(),cloud:s.translator==='cloud',
      deepl,apple:usesApple(s.translator),both:s.translator==='both',ask,groups:plan.batches.map(b=>b.parts)});
  } catch (_) { stopGoogle(s,'無法開啟翻譯，請再試一次'); }
}
function stopGoogle(s,message='') {
  cancelDeepL(s.google);
  cancelApple(s.google);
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
  const cmd=/^Snip:\d+:google:(\d+):(ready|start|close)(?::([a-zA-Z-]+))?$/.exec(title);
  if (!cmd || Number(cmd[1])!==g.id) return;
  if (cmd[2]==='close') { stopGoogle(s);return; }
  if (cmd[2]==='ready') { if(!g.deepL && !g.apple){g.deadline=Infinity;g.running=false}return; }
  if (g.running) return;
  if (translator()!==s.translator || (!!(pref('askTranslateTarget')??true))!==g.ask) {
    stopGoogle(s,'設定已變更，請重新截圖');return;
  }
  g.running=true;
  g.deadline=now()+50000;
  if (s.translator==='deepl' || usesApple(s.translator)) {
    if (!Object.values(targets).includes(cmd[3])) { stopGoogle(s,'無法開啟翻譯，請再試一次');return; }
    if (usesApple(s.translator)) startApple(s,cmd[3]);
    else startDeepL(s,cmd[3]);
    return;
  }
  // Never embed credentials in the package, HTML, URL, page title or logs.
  const key=s.translator==='cloud'?String(pref('googleCloudKey')||'').trim():'';
  if (s.translator==='cloud' && !/^[A-Za-z0-9_-]+$/.test(key)) {
    stopGoogle(s,'請先在設定填寫 Cloud API Key');return;
  }
  try { googleCall(s,'runGoogle',{id:g.id,key}); }
  catch (_) { stopGoogle(s,'無法開啟翻譯，請再試一次'); }
}
