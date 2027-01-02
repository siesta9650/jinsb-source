// Keep OCR text in UIKit. Never pass it to the WebView, log or pasteboard.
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
  // Let iOS handle language detection, the target language and any consent UI.
  const source=cls('NSAttributedString').alloc().initWithString_(text);
  if (!source) return null;
  optional(sheet,'setIsSourceEditable:',false);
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
