// Resolve the foreground at the user-chosen starting point, then recheck it
// throughout capture. Never assume that SpringBoard (the toolbar's host) is
// the owner of the content below it. Record only the method in diagnostics.
const springID='com.apple.springboard';
function appID(app) {
  const value=typeof app==='string'?app:
    optional(app,'bundleIdentifier')||optional(app,'bundleId')||optional(app,'displayIdentifier');
  return typeof value==='string' && value.length?value:null;
}
function scrollPoint(r) {
  return [r.screenFrame[2]*.5,r.screenFrame[3]*.42];
}
function loadScrollAX() {
  if (!cls('AXElement')) {
    optional(optional(cls('NSBundle'),'bundleWithPath:',
      '/System/Library/PrivateFrameworks/AXRuntime.framework'),'load');
  }
  return cls('AXElement');
}
function elementApp(element) {
  return appID(optional(element,'application'))||appID(element);
}
function scrollAncestor(ax,point) {
  const item=optional(cls('AXUIElement'),'scrollAncestorAtCoordinate:',point);
  if (!item) return null;
  if (item.respondsToSelector_?.('autoscrollInDirection:')) return item;
  return optional(ax,'elementWithUIElement:',item);
}
function layoutApp(r) {
  if (r.monitor===undefined) {
    const config=optional(cls('FBSDisplayLayoutMonitorConfiguration'),'configurationForDefaultMainDisplayMonitor');
    r.monitor=config?optional(cls('FBSDisplayLayoutMonitor'),'monitorWithConfiguration:',config):null;
  }
  const elements=optional(optional(r.monitor,'currentLayout'),'elements');
  const list=Array.isArray(elements)?elements:optional(elements,'allObjects');
  if (!Array.isArray(list)) return null;
  const [px,py]=scrollPoint(r);
  let owner=null;
  for (const element of list) {
    if (optional(element,'isSpringBoardElement') || !optional(element,'isUIApplicationElement')) continue;
    const id=appID(element);
    if (!id || id===springID) continue;
    const rect=optional(element,'frame');
    if (Array.isArray(rect)) {
      const [x,y,w,h]=rect;
      if (!(px>=x && px<x+w && py>=y && py<y+h)) continue;
    } else if (!optional(element,'fillsDisplayBounds')) continue;
    if (owner && id!==owner) return null;
    owner=id;
  }
  return owner;
}
function scrollApp(r) {
  const spring=cls('UIApplication').sharedApplication();
  const app=optional(spring,'_accessibilityFrontMostApplication');
  const top=appID(app)||appID(optional(app,'application'));
  if (top && top!==springID) { r.via='SpringBoard';return top; }
  // Do not substitute an underlying window if a previously working
  // foreground query switches back to the Home Screen.
  if (top===springID && r.app && r.via==='SpringBoard') return null;
  const display=layoutApp(r);
  if (display) { r.via='DisplayLayout';return display; }
  const ax=loadScrollAX(),point=scrollPoint(r);
  const atPoint=appID(optional(ax,'applicationAtCoordinate:',point));
  if (atPoint) { r.via='AXPoint';return atPoint===springID?null:atPoint; }
  const hit=optional(ax,'elementAtCoordinate:withVisualPadding:',point,false);
  const owner=elementApp(hit)||elementApp(scrollAncestor(ax,point));
  if (owner) { r.via='AXView';return owner===springID?null:owner; }
  const current=appID(optional(optional(ax,'systemWideElement'),'currentApplication'));
  if (current && current!==springID) { r.via='AXCurrent';return current; }
  r.via=top===springID?'Home':app?'NoID':'Unavailable';
  return null;
}
