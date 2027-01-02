// PullOver uses a screen-sized pass-through window even when only its edge
// handle is visible. Confirm the name or the handle inside its slider. Other
// system windows also use this class and must remain visible.
function isPullOver(win,level) {
  if (level!==1999) return false;
  if (optional(win,'debugName')==='PullOver') return true;
  const views=optional(win,'subviews');
  return Array.isArray(views) && views.some(view=>{
    const children=optional(view,'subviews');
    return Array.isArray(children) && children.some(v=>optional(v,'accessibilityLabel')==='PullOver');
  });
}
function isFloatingOverlay(win,own,plain,pass) {
  if (!win || (own && (win===own || optional(win,'isEqual:',own)))) return false;
  const plainWindow=optional(win,'isMemberOfClass:',plain);
  if (!plainWindow && !(pass && optional(win,'isKindOfClass:',pass))) return false;
  const level=Number(optional(win,'windowLevel'));
  if (!(level>=1000) || optional(win,'isHidden') || optional(win,'isKeyWindow')) return false;
  const display=optional(win,'screen') || optional(optional(win,'windowScene'),'screen');
  if (!optional(display,'isEqual:',screen)) return false;
  if (!plainWindow) return isPullOver(win,level);

  // Limit generic matches to clear, raised UIWindows with a plain or absent
  // controller and either a compact frame or disabled interaction (NetHUD).
  const controller=optional(win,'rootViewController');
  if (controller && (!optional(controller,'isMemberOfClass:',cls('UIViewController')) ||
      optional(controller,'presentedViewController'))) return false;
  const color=optional(win,'backgroundColor');
  if (color && !optional(color,'isEqual:',clear())) return false;
  const interactive=optional(win,'isUserInteractionEnabled');
  if (interactive!=null && !interactive) return true;
  const frame=optional(win,'frame'),[,,w,h]=screen.bounds();
  return Array.isArray(frame) && frame[2]>0 && frame[3]>0 && frame[2]*frame[3]<w*h*.45;
}
function suppressOverlays(pending,own=null) {
  const plain=cls('UIWindow'),pass=cls('SBFTouchPassThroughWindow');
  const visible=optional(plain,'allWindowsIncludingInternalWindows:onlyVisibleWindows:',true,true);
  const app=cls('UIApplication').sharedApplication();
  const embedded=optional(optional(app,'windowSceneManager'),'embeddedDisplayWindowScene');
  const local=optional(embedded,'windows') || optional(optional(own,'windowScene'),'windows') || optional(app,'windows');
  const windows=new Set([...(Array.isArray(visible)?visible:[]),...(Array.isArray(local)?local:[])]);
  const saved=pending.overlays=[];
  for (const p of pins) {
    if (p.visible && optional(p.win,'alpha')>0) {
      saved.push({win:p.win,alpha:p.win.alpha()});
      p.win.setAlpha_(0);
    }
  }
  for (const win of windows) {
    if (!isFloatingOverlay(win,own,plain,pass)) continue;
    const alpha=optional(win,'alpha');
    if (!(alpha>0 && alpha<=1)) continue;
    // Leave isHidden untouched. HUDs can automatically unhide themselves,
    // and a plugin may legitimately hide its own window during the capture.
    saved.push({win,alpha});
    win.setAlpha_(0);
  }
  if (saved.length) log('Snip · 暫隱懸浮視窗 '+saved.length);
}
function restoreOverlays(pending) {
  if (!pending?.overlays) return;
  const saved=pending.overlays;
  pending.overlays=null;
  for (const {win,alpha} of saved) {
    if (optional(win,'alpha')===0) optional(win,'setAlpha:',alpha);
  }
}
function overlayReappeared(pending) {
  return pending.overlays?.some(({win})=>optional(win,'alpha')>0 && !optional(win,'isHidden'));
}
// Keep the original preference key and strings so 0.6.8 choices survive updates.
// Each ordinary screenshot is a first frame, including a switch from Scroll.
function shouldHideOverlays(first) {
  switch (pref('scrollOverlays')) {
    case '不隱藏 / Always show': return false;
    case '全部隱藏 / Always hide': return true;
    // Existing installs may not yet have a stored preference.
    default: return !first;
  }
}
