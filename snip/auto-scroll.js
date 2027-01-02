// Auto is opt-in for a single foreground scroll session. Use the app's own
// scroll action when available. Neither a touch stream nor a system-wide
// accessibility setting is needed. Never adopt an existing auto-scroll.
function autoTarget(r) {
  const ax=loadScrollAX(),point=scrollPoint(r);
  function usable(item) {
    if (!item || !item.respondsToSelector_('autoscrollInDirection:') ||
        !item.respondsToSelector_('pauseAutoscrolling') ||
        optional(item,'isSystemApplication') || optional(item,'isAutoscrolling')) return false;
    const owner=elementApp(item);
    const scrollable=optional(item,'canScrollInAtLeastOneDirection');
    return owner===r.app && (scrollable==null || !!scrollable);
  }
  try {
    const ancestor=scrollAncestor(ax,point);
    if (usable(ancestor)) return ancestor;
    const hit=optional(ax,'elementAtCoordinate:withVisualPadding:',point,false);
    const app=optional(hit,'application')||optional(ax,'applicationAtCoordinate:',point);
    for (const node of [hit,app]) {
      const views=optional(node,'scrollViewsForAutoScroll');
      for (let i=0;views && i<Math.min(views.length,12);i++) {
        const view=views[i],rect=optional(view,'visibleFrame')||optional(view,'frame');
        if (!rect) continue;
        const [x,y,w,h]=rect;
        if (point[0]>=x && point[0]<x+w && point[1]>=y && point[1]<y+h && usable(view)) return view;
      }
    }
    let node=hit;
    for (let i=0;node && i<5;i++) {
      if (usable(node)) return node;
      node=optional(node,'elementParent');
    }
    log('Snip · 捲動區域偵測 AX/上層/元件/應用 '+[ax,ancestor,hit,app].map(x=>Number(!!x)).join(''));
  } catch (_) {}
  return null;
}
function pausePulse(a) {
  if (!a?.target) return;
  const target=a.target;
  a.target=null;
  optional(target,'pauseAutoscrolling');
}
function cancelAuto(r) {
  const a=r.auto;
  r.auto=null;
  pausePulse(a);
}
function stopAuto(s,key) {
  const r=s.roll;
  cancelAuto(r);
  r.pending=null;
  s.win.setHidden_(false);
  optional(r.web,'evaluateJavaScript:completionHandler:','window.clearJob()',null);
  if (key) scrollState(s,key);
  return session===s && !!s.roll;
}
function startAuto(s) {
  const r=s.roll;
  if (scrollLimit(r)) { scrollState(s,'limit');return; }
  if (!captureAllowed()) { scrollState(s,'denied');return; }
  const t=now();
  r.auto={started:t,progress:t,next:t,check:t,hold:650,phase:'identify',joined:0,follow:false};
  identifyAuto(s);
}
function identifyAuto(s) {
  const r=s.roll,a=r.auto;
  // Display layout updates can arrive on a later main-loop turn. Wait briefly
  // without moving or capturing anything else, and allow Stop throughout.
  if (!r.app) r.app=scrollApp(r);
  if (!r.app) {
    if (now()-a.started>=800) {
      log('Snip · 無法確認前景 App，僅手動接圖 · '+r.via);
      stopAuto(s,'manual');return;
    }
    a.next=now()+200;
    scrollState(s,'identify');return;
  }
  log('Snip · 自動接圖前景確認 '+r.via);
  a.phase='go';
  scrollState(s,'moving');
}
function followScroll(s) {
  const a=s.roll.auto;
  pausePulse(a);
  a.phase='watch';a.follow=true;a.next=now()+550;
  log('Snip · 請手動捲動，停穩後自動接圖');
  scrollState(s,'follow');
}
function driveScroll(s,a) {
  const target=autoTarget(s.roll);
  if (!currentScroll(s) || s.roll.auto!==a) return;
  if (!target) { log('Snip · 找不到支援自動捲動的區域');followScroll(s);return; }
  if (!captureAllowed()) { stopAuto(s,'denied');return; }
  // A single, bounded downward pulse (UIAccessibilityScrollDirectionDown).
  // Match its result before scheduling the next movement.
  a.target=target;
  if (!optional(target,'autoscrollInDirection:',4)) {
    if (optional(target,'isAutoscrolling')) pausePulse(a);
    else a.target=null;
    log('Snip · App 未接受自動捲動');
    followScroll(s);return;
  }
  a.phase='pulse';
  if (!a.joined) log('Snip · 已開始自動捲動');
  a.next=now()+a.hold;
  const deadline=a.next;
  // Stop even if the normal web view polling loop is delayed.
  after(a.hold/1000,()=>{
    if (a.target===target && a.next===deadline) pausePulse(a);
  });
}
function autoUnchanged(s) {
  const a=s.roll.auto;
  if (a.joined) { stopAuto(s,'end');return; }
  log('Snip · 自動捲動後畫面未移動');
  followScroll(s);
}
function continueAuto(s,delta) {
  const r=s.roll,a=r.auto;
  a.progress=now();a.joined++;
  // Aim for generous overlap even if the app scrolls at a different speed.
  a.hold=Math.max(180,Math.min(2200,Math.round(a.hold*r.height*.38/delta)));
  a.phase=a.follow?'watch':'go';
  a.next=now()+(a.follow?480:180);
  scrollState(s,a.follow?'follow':'moving');
}
function tickAuto(s) {
  const r=s.roll,a=r.auto,t=now();
  if (t>=a.check || (!r.pending && t>=a.next)) {
    if (!currentScroll(s)) return;
    if (!captureAllowed()) { stopAuto(s,'denied');return; }
    a.check=t+200;
  }
  if (t-a.started>=45000 || t-a.progress>=12000) { stopAuto(s,'idle');return; }
  if (r.pending || t<a.next) return;
  if (a.phase==='identify') identifyAuto(s);
  else if (a.phase==='go') driveScroll(s,a);
  else if (a.phase==='pulse') {
    pausePulse(a);
    a.phase='settle';a.next=now()+280;
  } else if (a.phase==='settle') nextPage(s);
  else if (a.phase==='watch') watchScroll(s);
}
// Follow mode leaves the controls visible. Centre-only probes are disposable
// and can never be added to the long image. A stable change requests a clean
// capture, subject to the same foreground, size and overlap checks as Add.
function watchScroll(s) {
  const r=s.roll;
  try {
    // Decode straight to the narrow probe instead of materializing and
    // encoding a full-size screenshot each time the user pauses.
    const image=readSnapshot();
    if (!currentScroll(s)) return;
    const decoded=imageSource(image,true);
    const [,,w,h]=decoded.source.extent();
    if (w!==r.width || h!==r.height) throw Error();
    const old=scrollProbe(r.pages[r.pages.length-1],r.height);
    const live=scrollProbe({image},r.height,decoded);
    const bottom=Math.floor(r.height*Math.min(.68,(s.frame[1]-8)/r.screenFrame[3]));
    const id=++r.serial;
    r.pending={id,watch:true,deadline:now()+3500};
    r.web.evaluateJavaScript_completionHandler_('window.observeScroll('+
      [id,r.height,bottom,JSON.stringify(old),JSON.stringify(live)].join(',')+')',null);
  } catch (_) { scrollState(s,'retry'); }
}
function watchedPage(s,id,result) {
  const r=s.roll,a=r.auto;
  if (!a?.follow || !r.pending?.watch || r.pending.id!==id) return;
  r.pending=null;
  if (result==='retry') { stopAuto(s,'retry');return; }
  if (result==='still') { nextPage(s);return; }
  a.next=now()+(result==='moving'?400:650);
}
