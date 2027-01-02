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
// Keep the full saved bitmap for the tap. Only the small UIImageView needs
// a scaled copy, bounded by the actual thumbnail area at screen resolution.
function longThumbnail(image,width,height) {
  try {
    const [iw,ih]=image.size(),scale=Number(screen.scale())||1;
    const k=Math.min(image.scale(),width*scale/iw,height*scale/ih);
    const w=Math.max(1,Math.round(iw*k)),h=Math.max(1,Math.round(ih*k));
    const small=drawBitmap({bitmap:image},[0,0,w,h],w,h,1,null);
    if (small && small.CGImage()) return small;
    const data=scrollPNG(image,w,h);
    return cls('UIImage').imageWithData_scale_(data,1)||image;
  } catch (_) { return image; }
}
function showSavedPreview(image,message,copyFailed,capturer=null,isLong=false) {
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
    const pw=width-6,ph=height-6-(copyFailed?26:0);
    const photo=cls('UIImageView').alloc().initWithFrame_([3,3,pw,ph]);
    photo.setContentMode_(1); // Scale to fit, including very narrow crops.
    photo.setImage_(isLong?longThumbnail(image,pw,ph):image);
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
    button.setAccessibilityLabel_(tr(message)+'. '+tr(isLong?'重新編輯長截圖':'在 iOS 標示中開啟'));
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
    s.preview={image,button,target,swipe,screenRect,width,capturer,isLong};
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
  // A slow system preview may arrive after the local fallback was shown.
  if (s.preview.capturer && showingScreenshot(screenshotWindow(s.preview))) { close(); return; }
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
  if (!enabled || locked()) { close(); return; }
  if (p.capturer && showingScreenshot(screenshotWindow(p))) { close(); return; }
  close();
  if (p.isLong) {
    // A long image that cannot use the normal system presenter should still
    // be editable over the current app, using the original saved pixels.
    log('Snip · 本機縮圖重新編輯長截圖');
    try { edit(p.image,true); } catch (_) { markupUnavailable(); }
    return;
  }
  log('Snip · 本機縮圖直接開啟標示');
  openMarkup(p.image);
}
