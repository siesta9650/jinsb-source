// Present text input at normal UIWindow level, independently of the elevated
// screenshot toolbar. Restore the overlay level on every dismissal path.
function removeTextField(s) {
  const t=s.text;
  if (!t) return;
  s.text=null;
  optional(t.field,'resignFirstResponder');
  optional(t.field,'removeFromSuperview');
  if (t.controller && optional(t.controller,'presentingViewController')) {
    optional(t.controller,'dismissViewControllerAnimated:completion:',false,null);
  }
  s.win.setWindowLevel_(t.level);
  if (session===s && !s.leaving && enabled && !locked()) optional(s.win,'makeKeyWindow');
}
function textReply(s,id,op,value='') {
  if (session!==s || s.leaving) return;
  const args=JSON.stringify([id,op,value]);
  s.web.evaluateJavaScript_completionHandler_('window.textReply(...'+args+')',null);
}
function currentText(s,t) {
  return s.text===t && stillEditing(s);
}
function placeText(t,f) {
  t.field.setFrame_(f);
  if (!t.buttons) return;
  const [x,y,w]=f;
  t.buttons[0].setFrame_([x,y-43,60,38]);
  t.buttons[1].setFrame_([x+w-60,y-43,60,38]);
}
function finishNativeText(owner,orig,button) {
  const s=session,t=s && s.text;
  if (!t || !t.buttons || !optional(owner,'isEqual:',s.root) || !currentText(s,t)) return;
  const index=Number(button.tag());
  if (!t.buttons[index] || !optional(button,'isEqual:',t.buttons[index])) return;
  if (index===0) {
    removeTextField(s);
    textReply(s,t.id,'cancel');
  } else applyText(s,t);
}
function applyText(s,t) {
  try {
    optional(t.field,'unmarkText');
    const value=t.field.text() || '';
    if (typeof value!=='string') throw Error();
    if (value.length>240) { textReply(s,t.id,'limit'); return; }
    removeTextField(s);
    textReply(s,t.id,'apply',value);
  } catch (_) { textReply(s,t.id,'retry'); }
}
function presentTextController(s,t) {
  // The controller and both controls belong to Snip. Do not present into a
  // different app or alter the system keyboard or its windows.
  // A sheet would not turn with the upright window. Use the inline field then.
  if (!EditorController || !cls('UIButton') || s.turn>1) return;
  try {
    const vc=cls('UIViewController').alloc().init();
    vc.setModalPresentationStyle_(5); // UIModalPresentationOverFullScreen
    optional(vc,'setModalInPresentation:',true);
    vc.view().setBackgroundColor_(clear());
    const buttons=['取消','確定'].map((name,index)=>{
      const b=cls('UIButton').buttonWithType_(1);
      b.setTag_(index);
      b.setTitle_forState_(tr(name),0);
      b.setTitleColor_forState_(cls('UIColor').whiteColor(),0);
      b.setBackgroundColor_(index?cls('UIColor').colorWithRed_green_blue_alpha_(0.03,0.48,0.95,1):clear());
      b.layer().setCornerRadius_(19);
      b.addTarget_action_forControlEvents_(s.root,'snipFinishText:',64);
      vc.view().addSubview_(b);
      return b;
    });
    s.root.presentViewController_animated_completion_(vc,false,null);
    if (!optional(vc,'presentingViewController')) return;
    t.controller=vc;
    t.buttons=buttons;
  } catch (_) { /* Inline UIKit field on hosts without controller support. */ }
}
function keyboardState(s,t) {
  optional(t.view,'layoutIfNeeded');
  const insets=optional(t.view,'safeAreaInsets');
  const frame=optional(t.guide,'layoutFrame');
  const bottom=Array.isArray(insets)?Math.round(insets[2]):null;
  const height=Array.isArray(frame)?Math.round(frame[3]):null;
  const visible=height!=null && height>(bottom??44)+1;
  const focus=!!optional(t.field,'isFirstResponder');
  const key=!!optional(s.win,'isKeyWindow');
  return {key,focus,visible,height,bottom};
}
function focusText(s,t) {
  if (!currentText(s,t)) return;
  if (!optional(s.win,'isKeyWindow')) optional(s.win,'makeKeyAndVisible');
  optional(t.view,'layoutIfNeeded');
  if (!optional(t.field,'isFirstResponder')) optional(t.field,'becomeFirstResponder');
}
function checkKeyboard(s,t,retried) {
  if (!currentText(s,t)) return;
  const k=keyboardState(s,t);
  log('Snip · 原生文字 '+(t.controller?'視窗':'內嵌')+' 主視窗 '+Number(k.key)+
    ' 焦點 '+Number(k.focus)+' 鍵盤高度 '+(k.height??-1)+' 底部 '+(k.bottom??-1)+
    ' 層級 '+Number(optional(s.win,'windowLevel'))+' 重試 '+Number(retried));
  if (k.visible && k.focus) return;
  // Focus alone isn't proof of a keyboard. A hidden guide may still have the
  // full bottom safe-area height. Never interrupt composition or active typing.
  if (optional(t.field,'markedTextRange') || optional(t.field,'text')!==t.initial) return;
  if (!retried && (!k.focus || (k.height!=null && !k.visible))) {
    optional(t.field,'resignFirstResponder');
    optional(s.win,'makeKeyAndVisible');
    after(0.08,()=>{
      if (!currentText(s,t)) return;
      focusText(s,t);
      optional(t.field,'reloadInputViews');
    });
    after(0.9,()=>checkKeyboard(s,t,true));
    return;
  }
  if (!k.focus || (k.height!=null && !k.visible)) {
    // Leave the field editable for a direct tap or a hardware keyboard.
    t.missing=true;
    t.nextCheck=now()+350;
    textReply(s,t.id,'missing');
  }
}
function checkTextRecovery(s) {
  const t=s.text;
  if (!t?.missing || now()<t.nextCheck) return;
  t.nextCheck=now()+450;
  const k=keyboardState(s,t);
  if ((k.visible && k.focus) || optional(t.field,'text')!==t.initial) {
    t.missing=false;
    textReply(s,t.id,'visible');
  }
}
function showTextField(s,id,frame,value) {
  const field=cls('UITextView').alloc().initWithFrame_textContainer_(frame,null);
  if (!field) throw Error();
  const t=s.text={id,field,initial:value,level:optional(s.win,'windowLevel')??2001};
  optional(s.web,'endEditing:',true);
  s.win.setWindowLevel_(0);
  optional(s.win,'makeKeyAndVisible');
  presentTextController(s,t);
  t.view=t.controller?t.controller.view():s.stage;
  t.guide=optional(t.view,'keyboardLayoutGuide');
  optional(t.guide,'setFollowsUndockedKeyboard:',true);
  field.setBackgroundColor_(black());
  field.setTextColor_(cls('UIColor').whiteColor());
  field.setFont_(cls('UIFont').systemFontOfSize_(18));
  field.setText_(value);
  optional(field,'setEditable:',true);
  optional(field,'setSelectable:',true);
  optional(field,'setAccessibilityLabel:',tr('標註文字'));
  optional(field,'setKeyboardAppearance:',1);
  optional(field,'setOverrideUserInterfaceStyle:',2);
  optional(field,'setTextContainerInset:',[9,7,9,7]);
  optional(optional(field,'layer'),'setCornerRadius:',13);
  optional(field,'setClipsToBounds:',true);
  t.view.addSubview_(field);
  placeText(t,frame);
  optional(field,'setSelectedRange:',[value.length,0]);
  // Let the presenting transition and the originating WebKit tap finish.
  after(0.05,()=>focusText(s,t));
  after(0.78,()=>checkKeyboard(s,t,false));
  textReply(s,id,'ready',t.controller?'modal':'inline');
}
function textCommand(s,encoded) {
  if (s.busy || !stillEditing(s) || encoded.length>8192) return;
  let id,op;
  try {
    const data=JSON.parse(encoded);
    ({id,op}=data);
    if (!Number.isSafeInteger(id) || id<1) return;
    if (op==='open' || op==='place') {
      const f=data.frame;
      if (!Array.isArray(f) || f.length!==4 || !f.every(Number.isFinite) ||
          f[0]<0 || f[1]<43 || f[2]<120 || f[3]<1 ||
          f[0]+f[2]>s.frame[2]+2 || f[1]+f[3]>s.frame[3]+2) return;
      if (op==='place') {
        if (s.text?.id===id) placeText(s.text,f);
        return;
      }
      if (id<=(s.textId||0) || typeof data.value!=='string' || data.value.length>240) return;
      removeTextField(s);
      s.textId=id;
      showTextField(s,id,f,data.value);
      return;
    }
    if (s.text?.id!==id) return;
    if (op==='cancel') removeTextField(s);
    else if (op==='apply') applyText(s,s.text);
  } catch (_) {
    if (!Number.isSafeInteger(id) || s.textId!==id) return;
    if (op==='open') {
      removeTextField(s);
      textReply(s,id,'web');
    } else textReply(s,id,'retry');
    log('Snip · 原生文字輸入未完成');
  }
}
