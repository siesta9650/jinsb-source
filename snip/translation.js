const targets=__TARGETS__;
const targetLanguage=()=>targets[pref('translateTarget')] || 'zh-TW';
function translator() {
  const value=pref('translateEngine');
  return value==='iOS Translate'?'ios':value==='Google Cloud'?'cloud':'google';
}
function googleOrigin(engine) {
  if (engine==='ios') return "'none'";
  return engine==='cloud'?'https://translation.googleapis.com/language/translate/v2':
    'https://translate.googleapis.com/translate_a/single';
}

// iOS keeps the original system sheet and never hands text to the editor.
function systemTranslation(text) {
  let type=cls('LTUITranslationViewController');
  if (!type) {
    const bundle=optional(cls('NSBundle'),'bundleWithPath:',
      '/System/Library/PrivateFrameworks/TranslationUIServices.framework');
    optional(bundle,'load');
    type=cls('LTUITranslationViewController');
  }
  if (!type) return null;
  const available=optional(type,'isAvailable');
  if (available!=null && !available) return null;
  const sheet=type.alloc().init();
  if (!sheet || !sheet.respondsToSelector_('setText:')) return null;
  // Let iOS handle source detection, language availability and any consent UI.
  const source=cls('NSAttributedString').alloc().initWithString_(text);
  if (!source) return null;
  optional(sheet,'setIsSourceEditable:',false);
  const locale=optional(cls('NSLocale'),'localeWithLocaleIdentifier:',targetLanguage());
  if (locale) optional(sheet,'setTargetLocale:',locale);
  sheet.setText_(source);
  return sheet;
}

// On systems without a directly presentable translation sheet, offer the
// standard selection menu in a read-only, scrollable text view.
function selectableTranslation(s,text) {
  const sheet=cls('UIViewController').alloc().init();
  const view=sheet.view();
  const bounds=optional(view,'bounds') || s.frame;
  const w=bounds[2], h=bounds[3];
  const title=cls('UILabel').alloc().initWithFrame_([16,20,w-(EditorController?90:32),36]);
  title.setText_(tr('長按文字，從選單選擇「翻譯」'));
  title.setTextAlignment_(1);
  title.setFont_(cls('UIFont').boldSystemFontOfSize_(15));
  title.setAdjustsFontSizeToFitWidth_(true);
  title.setAutoresizingMask_(2);
  const field=cls('UITextView').alloc().initWithFrame_textContainer_([16,62,w-32,h-82],null);
  field.setAutoresizingMask_(18);
  field.setEditable_(false);
  field.setSelectable_(true);
  field.setFont_(cls('UIFont').systemFontOfSize_(18));
  field.setText_(text);
  view.setBackgroundColor_(cls('UIColor').systemBackgroundColor());
  view.addSubview_(title);
  view.addSubview_(field);
  if (EditorController) {
    const done=cls('UIButton').buttonWithType_(1);
    done.setTitle_forState_(tr('完成'),0);
    done.setFrame_([w-72,16,64,44]);
    done.setAutoresizingMask_(1);
    done.addTarget_action_forControlEvents_(s.root,'snipCloseTranslation:',64);
    view.addSubview_(done);
  }
  return sheet;
}
function finishTranslation(owner) {
  const s=session;
  if (s?.translation?.manual && optional(owner,'isEqual:',s.root) && showingTranslation(s))
    optional(s.root,'dismissViewControllerAnimated:completion:',true,null);
}
function showingTranslation(s) {
  const current=optional(s.root,'presentedViewController');
  const sheet=s.translation.sheet;
  return current===sheet || !!optional(current,'isEqual:',sheet);
}
function closeTranslation(s) {
  if (showingTranslation(s)) optional(s.root,'dismissViewControllerAnimated:completion:',false,null);
  if (s.translation.level!=null) optional(s.win,'setWindowLevel:',s.translation.level);
  s.translation=null;
}
function presentTranslation(s,text,manual=false) {
  if (!stillEditing(s)) return;
  if (optional(s.root,'presentedViewController')) { resume(s,'無法開啟翻譯，請再試一次'); return; }
  try {
    const sheet=manual?selectableTranslation(s,text):systemTranslation(text);
    if (!sheet) throw Error();
    optional(sheet,'setModalPresentationStyle:',1); // page sheet, swipe down to return
    optional(optional(sheet,'sheetPresentationController'),'setPrefersGrabberVisible:',true);
    const level=optional(s.win,'windowLevel');
    s.translation={sheet,manual,text,level,seen:false,deadline:now()+1800};
    // Keep the native text menu and any system language picker above the editor.
    if (level!=null) optional(s.win,'setWindowLevel:',0);
    s.root.presentViewController_animated_completion_(sheet,true,null);
    log(manual?'Snip · 使用文字選取選單':'Snip · 開啟系統翻譯');
  } catch (_) {
    if (s.translation) closeTranslation(s);
    if (!manual) presentTranslation(s,text,true);
    else resume(s,'無法開啟翻譯，請再試一次');
  }
}
function checkTranslation(s) {
  const t=s.translation;
  if (showingTranslation(s)) {
    t.seen=true;
    t.text=null;
    return;
  }
  if (!t.seen && now()<t.deadline) return;
  closeTranslation(s);
  if (!t.seen && !t.manual) { presentTranslation(s,t.text,true); return; }
  resume(s,t.seen?'':'無法開啟翻譯，請再試一次');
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
  if (rows.length>800 || rows.reduce((n,r)=>n+r.text.length,0)>48000) {
    resume(s,'文字過多，請縮小選區');return;
  }
  try {
    const id=++googleID, w=rect[2], h=rect[3];
    const swatch=previewPNG(image,w,h,Math.min(1,320/w,1536/h,Math.sqrt(130000/(w*h))),600*1024);
    if (!stillEditing(s)) return;
    s.google={id,deadline:now()+6000,last:s.web.title()};
    if (s.bars) for (const group of s.bars.panels) setBarVisibility(group,false,s.reduced);
    googleCall(s,'offerGoogle',{id,rows,rect,swatch,targets,target:targetLanguage(),cloud:s.translator==='cloud'});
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
  const cmd=/^Snip:\d+:google:(\d+):(ready|start|close)$/.exec(title);
  if (!cmd || Number(cmd[1])!==g.id) return;
  if (cmd[2]==='close') { stopGoogle(s);return; }
  if (cmd[2]==='ready') { g.deadline=Infinity;g.running=false;return; }
  if (g.running) return;
  if (translator()!==s.translator) { stopGoogle(s,'設定已變更，請重新截圖');return; }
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
