// Apple's translation, on the device. A script cannot call the Swift framework,
// so the app jinsb-Duo does it, as for its tweak Translate-Duo: a request file
// and a Darwin notification, answered the same way. No text leaves the iPhone.
const appleTaken='com.beinglida.translate.taken',appleDone='com.beinglida.translate.done';
const appleMissing='請先開啟 jinsb-Duo 並注入，Apple 翻譯由它執行。';
let appleID=Date.now()%1000000000,appleFolder=null;
function applePath(name) {
  if (!appleFolder) {
    const files=cls('NSFileManager').defaultManager();
    const home='/var/mobile/Library';
    appleFolder=['/SpringBoard/Translate-Duo','/Translate-Duo','/Caches/Translate-Duo'].map(p=>home+p).find(path=>{
      try {
        return files.createDirectoryAtPath_withIntermediateDirectories_attributes_error_(path,true,null,null) &&
          files.isWritableFileAtPath_(path);
      } catch (_) { return false; }
    })||null;
    if (!appleFolder) throw Error('folder');
  }
  return appleFolder+'/'+name+'.json';
}
function removeAppleFiles() {
  if (!appleFolder) return;
  const files=cls('NSFileManager').defaultManager();
  for (const name of ['request','answer']) optional(files,'removeItemAtPath:error:',applePath(name),null);
}
function cancelApple(g) {
  if (!g?.apple) return;
  g.apple=null;
  removeAppleFiles();
}
function appleResult(s,a,error,values=null) {
  const g=s.google;
  if (!g || g.apple!==a) return;
  cancelApple(g);
  if (!stillEditing(s)) return;
  g.deadline=now()+6000;
  try { googleCall(s,'finishDeepL',{id:g.id,values:error?null:values,error}); }
  catch (_) { stopGoogle(s,'無法開啟翻譯，請再試一次'); }
}
function joinLines(lines) {
  return lines.map(l=>l.text).reduce((left,right)=>{
    const tight=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}、。，）」』]$/u.test(left) &&
      /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}（「『、。，]/u.test(right);
    return left+(tight?'':' ')+right;
  });
}
// A paragraph is translated as a whole. Share the result among its original
// lines by their width. Every line gets something, and words stay together.
function shareLines(text,lines) {
  text=text.trim().replace(/\s+/g,' ');
  if (lines.length===1) return [text];
  let units=text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー][、。，．！？：；）」』”’…]*|[^\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]+\s?|\s/gu)||[];
  // Thai has no spaces, and a short translation can have fewer words than lines.
  if (units.length<lines.length || units.some(u=>u.length>text.length/lines.length*1.5)) units=text.match(/\S\p{M}*\s?/gu)||[];
  const size=u=>[...u].reduce((n,c)=>n+(/[\u2e80-\uffef]/.test(c)?2:1),0);
  const total=units.reduce((n,u)=>n+size(u),0),width=lines.reduce((n,l)=>n+l.w,0);
  const out=[];
  let i=0,used=0,wanted=0;
  lines.forEach((line,row)=>{
    const rest=lines.length-row-1;
    wanted+=total*line.w/width;
    let part='';
    while (i<units.length && (!rest || !part.trim() || (units.length-i>rest && used+size(units[i])/2<=wanted))) {
      used+=size(units[i]);part+=units[i++];
    }
    out.push(part.trim());
  });
  return out.every(Boolean)?out:null;
}
// Apple needs both languages. Name them, with the one to translate into last.
function appleNames(codes,target) {
  const names=codes.map(code=>{
    const own={'zh-Hans':'zh-CN','zh-Hant':'zh-TW'}[code]||code;
    return Object.keys(targets).find(name=>targets[name]===own)||code;
  });
  const into=Object.keys(targets).find(name=>targets[name]===target);
  return [...new Set([...names,into])].join(' + ');
}
function startApple(s,target) {
  const g=s.google,plan=g.plan,parts=plan.batches.flatMap(b=>b.parts);
  if (parts.length>200) { stopGoogle(s,'文字過多，請縮小選區');return; }
  if (typeof post!=='function' || typeof onPost!=='function' || !cls('NSJSONSerialization')) {
    stopGoogle(s,'目前環境無法使用 Apple 翻譯，請確認 jinsb 已開啟 Stay without jinsb。');return;
  }
  const a=g.apple={id:++appleID,parts,target,taken:false};
  try {
    applePath('request');removeAppleFiles();
    const body=cls('NSJSONSerialization').dataWithJSONObject_options_error_({id:a.id,
      target:{'zh-CN':'zh-Hans','zh-TW':'zh-Hant'}[target]||target,
      texts:parts.map(part=>joinLines(part.map(id=>plan.lines[id])))},0,null);
    if (!body || !body.length() || !body.writeToFile_atomically_(applePath('request'),true)) throw Error();
    post('com.beinglida.translate.ask');
    log('Snip · 向 jinsb-Duo 要求 Apple 翻譯 '+parts.length+' 段 → '+target);
  } catch (_) {
    log('Snip · 無法寫入 Apple 翻譯要求');
    appleResult(s,a,appleMissing);return;
  }
  after(3,()=>{
    if (a.taken || g.apple!==a) return;
    log('Snip · jinsb-Duo 沒有回應');
    appleResult(s,a,appleMissing);
  });
  after(25,()=>appleResult(s,a,'翻譯逾時，請再試一次'));
}
function appleAnswered() {
  const s=session,g=s?.google,a=g?.apple;
  if (!a) return;
  try {
    const data=cls('NSData').dataWithContentsOfFile_(applePath('answer'));
    if (!data || !data.length()) return;
    const answer=cls('NSJSONSerialization').JSONObjectWithData_options_error_(data,0,null);
    if (Number(answer?.id)!==a.id) return; // An answer to an earlier request.
    const out=answer.out,missing=Array.isArray(answer.missing)?answer.missing.map(String):[];
    if (!Array.isArray(out) || out.length!==a.parts.length) throw Error();
    const values=g.plan.lines.map(()=>null);
    let count=0;
    a.parts.forEach((part,i)=>{
      const lines=part.map(id=>g.plan.lines[id]);
      const text=typeof out[i]==='string' && out[i].trim()?out[i]:null;
      const shared=text && shareLines(text,lines);
      if (shared) count++;
      // What Apple could not translate stays as it was.
      part.forEach((id,j)=>{ values[id]=shared?shared[j]:g.plan.lines[id].text; });
    });
    log('Snip · Apple 翻譯 '+count+'/'+a.parts.length+(missing.length?' · 未下載 '+missing.join(' '):''));
    if (count) appleResult(s,a,null,values);
    else appleResult(s,a,missing.length?tr('請在「翻譯」App 下載語言：')+appleNames(missing,a.target):'Apple 無法翻譯這段文字或目標語言。');
  } catch (_) { appleResult(s,a,'翻譯失敗，請再試一次'); }
}
if (typeof onPost==='function') {
  try {
    onPost(appleTaken,()=>{ const a=session?.google?.apple;if (a) a.taken=true; });
    onPost(appleDone,appleAnswered);
  } catch (_) {}
}
