// Keep only the finished image for the short-lived thumbnail. The window
// covers just the button and never becomes key or blocks navigation gestures.
function previewFrame(image,screenRect,insets,copyFailed) {
  const [, , w,h]=screenRect, [iw,ih]=image.size();
  const landscape=w>h;
  const left=Math.max(0,insets?.[1]||0)+14;
  const bottom=Math.max(landscape?12:22,insets?.[2]||0)+12;
  const factor=Math.min(Math.min(w*.36,158)/iw,Math.min(h*.24,168)/ih);
  const width=Math.max(48,Math.round(iw*factor)+6,copyFailed?143:0);
  const height=Math.max(48,Math.round(ih*factor)+6)+(copyFailed?26:0);
  return [left,h-bottom-height,width,height];
}
function showSavedPreview(image,message,copyFailed) {
  if (!enabled || locked()) return;
  if (!image || !EditorController || !cls('UIButton')) { toast(message); return; }
  try {
    const screenRect=screen.bounds();
    const s=createWindow(previewFrame(image,screenRect,null,copyFailed),5500);
    const parent=optional(optional(s.win,'windowScene'),'keyWindow');
    const frame=previewFrame(image,screenRect,optional(parent,'safeAreaInsets'),copyFailed);
    const [, ,width,height]=frame;
    s.win.setFrame_(frame);
    s.reduced=reducedMotion;
    const button=cls('UIButton').buttonWithType_(0);
    const target=EditorController.alloc().init();
    const photo=cls('UIImageView').alloc().initWithFrame_([3,3,width-6,height-6-(copyFailed?26:0)]);
    photo.setContentMode_(1); // Scale to fit, including very narrow crops.
    photo.setImage_(image);
    photo.setUserInteractionEnabled_(false);
    photo.setClipsToBounds_(true);
    photo.layer().setCornerRadius_(8);
    optional(photo.layer(),'setCornerCurve:','continuous');
    button.setFrame_([0,0,width,height]);
    button.setBackgroundColor_(copyFailed?black():cls('UIColor').whiteColor());
    const layer=button.layer();
    layer.setCornerRadius_(11);
    optional(layer,'setCornerCurve:','continuous');
    optional(layer,'setShadowOpacity:',0.35);
    optional(layer,'setShadowRadius:',8);
    optional(layer,'setShadowOffset:',[0,3]);
    button.setIsAccessibilityElement_(true);
    button.setAccessibilityLabel_(tr(message)+'. '+tr('在系統截圖編輯器中開啟'));
    optional(button,'setAccessibilityHint:',tr('向左滑動關閉'));
    button.addTarget_action_forControlEvents_(target,'snipOpenPreview:',64);
    button.addSubview_(photo);
    if (copyFailed) {
      const label=cls('UILabel').alloc().initWithFrame_([3,height-27,width-6,24]);
      label.setText_(tr(message));label.setTextColor_(cls('UIColor').whiteColor());
      label.setFont_(cls('UIFont').boldSystemFontOfSize_(12));label.setTextAlignment_(1);
      label.setAdjustsFontSizeToFitWidth_(true);label.setUserInteractionEnabled_(false);
      button.addSubview_(label);
    }
    const swipe=cls('UISwipeGestureRecognizer')?.alloc().initWithTarget_action_(target,'snipHidePreview:');
    if (swipe) {
      swipe.setDirection_(2); // UISwipeGestureRecognizerDirectionLeft
      optional(swipe,'setCancelsTouchesInView:',true);
      button.addGestureRecognizer_(swipe);
    }
    s.preview={image,button,target,swipe,screenRect,width};
    s.root.view().addSubview_(button);
    s.win.setHidden_(false);
    if (!s.reduced) {
      animate(button,'opacity',0,1,0.15);
      animate(button,'transform.scale',0.84,1,0.21);
      animate(button,'transform.translation.y',10,0,0.21);
    }
  } catch (_) {
    log('Snip · 無法建立截圖縮圖');
    toast(message);
  }
}
function retirePreview(s) {
  if (session!==s || !s.preview || s.leaving) return;
  if (s.reduced) { close(); return; }
  s.leaving=true;
  const button=s.preview.button;
  button.setUserInteractionEnabled_(false);
  animate(button,'opacity',1,0,0.16);
  animate(button,'transform.translation.x',0,-s.preview.width-80,0.18);
  after(0.16,()=>{ if (session===s) close(); });
}
function maintainPreview(s) {
  if (s.preview.screenRect.join()!==screen.bounds().join()) { close(); return; }
  if (s.end-now()<=300) retirePreview(s);
}
function hidePreview(owner,orig,swipe) {
  const s=session;
  if (s?.preview && optional(owner,'isEqual:',s.preview.target) &&
      optional(swipe,'isEqual:',s.preview.swipe)) retirePreview(s);
}
function openPreview(owner,orig,button) {
  const s=session, p=s?.preview;
  if (!p || s.leaving || !optional(owner,'isEqual:',p.target) ||
      !optional(button,'isEqual:',p.button)) return;
  close();
  if (!enabled || locked()) return;
  try {
    // This request takes a UIImage. Never use the parameterless screenshot
    // action here: that would capture the current screen a second time.
    const service=cls('SSUIService').alloc().init();
    if (!service || !service.respondsToSelector_('showScreenshotUIForImage:options:')) throw Error();
    const options=cls('SSUIServiceOptions')?.alloc().init()||null;
    service.showScreenshotUIForImage_options_(p.image,options);
    log('Snip · 已送交原生截圖介面');
  } catch (_) {
    log('Snip · 系統截圖編輯器不可用');
    toast('已儲存，無法開啟系統編輯器');
  }
}
