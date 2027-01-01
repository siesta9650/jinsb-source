// A DOM focus change doesn't guarantee a software keyboard in a hosted web
// view. Mount a UITextView over the draft, in the editor's own key window.
function removeTextField(s) {
  const field = s.textField;
  s.textField = null;
  if (!field) return;
  optional(field,'resignFirstResponder');
  optional(field,'removeFromSuperview');
}
function textReply(s,id,op,value='') {
  if (session!==s || s.leaving) return;
  const args = JSON.stringify([id,op,value]);
  s.web.evaluateJavaScript_completionHandler_('window.textReply(...'+args+')',null);
}
function focusText(s,field) {
  if (s.textField!==field || !stillEditing(s)) return;
  if (!optional(s.win,'isKeyWindow')) optional(s.win,'makeKeyAndVisible');
  if (!optional(s.win,'isKeyWindow')) optional(s.win,'makeKeyWindow');
  if (!optional(field,'isFirstResponder')) optional(field,'becomeFirstResponder');
}
function showTextField(s,id,frame,value) {
  const type = cls('UITextView');
  const field = type.alloc().initWithFrame_textContainer_(frame,null);
  if (!field) throw Error();
  s.textField = field;
  field.setBackgroundColor_(black());
  field.setTextColor_(cls('UIColor').whiteColor());
  field.setFont_(cls('UIFont').systemFontOfSize_(18));
  field.setText_(value);
  optional(field,'setEditable:',true);
  optional(field,'setSelectable:',true);
  optional(field,'setAccessibilityLabel:','標註文字');
  optional(field,'setKeyboardAppearance:',1);
  optional(field,'setOverrideUserInterfaceStyle:',2);
  optional(field,'setTextContainerInset:',[9,7,9,7]);
  optional(optional(field,'layer'),'setCornerRadius:',13);
  optional(field,'setClipsToBounds:',true);
  optional(s.web,'endEditing:',true);
  s.root.view().addSubview_(field);
  optional(field,'setSelectedRange:',[value.length,0]);
  focusText(s,field);
  // One retry on the next turn if the window was still changing focus.
  after(0.12,()=>focusText(s,field));
  after(0.65,()=>{
    if (s.textField!==field || !stillEditing(s)) return;
    const guide = optional(s.root.view(),'keyboardLayoutGuide');
    const frame = optional(guide,'layoutFrame');
    const height = Array.isArray(frame) ? Math.round(frame[3]) : -1;
    const focused = optional(field,'isFirstResponder');
    log('Snip · 原生文字 主視窗 '+Number(!!optional(s.win,'isKeyWindow'))+
      ' 焦點 '+Number(!!focused)+' 鍵盤高度 '+height);
    // A hardware keyboard can legitimately have a zero-height layout guide.
    if (focused!=null && !focused) textReply(s,id,'unfocused');
  });
}
function textCommand(s,encoded) {
  if (s.busy || !stillEditing(s) || encoded.length>8192) return;
  let id,op;
  try {
    const data = JSON.parse(encoded);
    ({id,op} = data);
    if (!Number.isSafeInteger(id) || id<1) return;
    if (op==='open' || op==='place') {
      const f = data.frame;
      if (!Array.isArray(f) || f.length!==4 || !f.every(Number.isFinite) ||
          f[0]<0 || f[1]<0 || f[2]<1 || f[3]<1 ||
          f[0]+f[2]>s.frame[2]+2 || f[1]+f[3]>s.frame[3]+2) return;
      if (op==='place') {
        if (s.textId===id && s.textField) s.textField.setFrame_(f);
        return;
      }
      if (id<=(s.textId||0) || typeof data.value!=='string' || data.value.length>480) return;
      removeTextField(s);
      s.textId=id;
      showTextField(s,id,f,data.value);
      textReply(s,id,'ready');
      return;
    }
    if (id!==s.textId) return;
    if (op==='cancel') { removeTextField(s); return; }
    if (op==='paste' && !s.textField && s.padId===id) {
      // Only the dedicated Paste key requests text. Never inspect the
      // clipboard on activation, when opening the keyboard, or on a timer.
      const value = cls('UIPasteboard').generalPasteboard().string() || '';
      if (value.length>240) textReply(s,id,'limit');
      else textReply(s,id,'paste',value);
      return;
    }
    if (!s.textField || (op!=='apply' && op!=='pad')) return;
    // Commit the current IME composition before reading Chinese or Japanese.
    optional(s.textField,'unmarkText');
    const value = s.textField.text() || '';
    if (typeof value!=='string') throw Error();
    if (value.length>240) { textReply(s,id,'limit'); return; }
    removeTextField(s);
    s.padId = op==='pad' ? id : null;
    textReply(s,id,op,value);
  } catch (_) {
    if (!Number.isSafeInteger(id) || s.textId!==id) return;
    if (op==='open') {
      removeTextField(s);
      s.padId = id;
      textReply(s,id,'web');
    } else textReply(s,id,'retry');
    log('Snip · 原生文字輸入未完成');
  }
}
