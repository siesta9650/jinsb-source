// Drive the packaged plugin on a virtual clock. Each row has an absolute
// coordinate, except for fixed top/bottom bars on every captured screen.
const assert=require('node:assert/strict');
const simulate=require('./test.cjs');
const height=2556,width=1179;
function layer(rows,y=0){
  return {rows,extent:()=>[0,y,width,rows.length],
    imageByCroppingToRect_:([x,bottom,w,h])=>{
      assert.equal(x,0);assert.equal(width,w);
      return layer(rows.slice(rows.length-bottom-h,rows.length-bottom),bottom);
    },
    imageByApplyingTransform_:([a,b,c,d,x,t])=>{
      assert.deepEqual([a,b,c,d,x],[1,0,0,1,0]);return layer(rows,y+t);
    },
    imageByCompositingOverImage_:above=>{
      assert.equal(above.extent()[1],y+rows.length);
      return layer(above.rows.concat(rows),y);
    }};
}
function start(options={},install){
  let host;
  const s=simulate({renderer:'ok',material:'glass',presentation:'direct',
    preview:target=>'png'+target.size.join('x'),
    onDraw:([x,y],size,out,src)=>{
      out.rows=src?.rows?src.rows.slice(-y,size[1]-y):Array.from({length:height},(_,i)=>
        i<172?'header':i>=height-150?'footer':host.offset+i);
    },
    setup:(s,classes,objc)=>{
      host=s;s.offset=0;s.app='test.frst';s.permitted=true;
      const ci=classes.CIImage,ui=classes.UIImage;
      const original=ui.imageWithCIImage_;
      ui.imageWithCIImage_=src=>src.rows?{drawInRect_:rect=>s.input.drawInRect_(rect,src)}:original(src);
      ci.imageWithData_=data=>layer(data.rows);
      ci.imageWithCGImage_=data=>layer(data.rows);
      const make=classes.UIGraphicsImageRenderer.alloc().initWithSize_format_;
      classes.UIGraphicsImageRenderer.alloc().initWithSize_format_=(...args)=>{
        const renderer=make(...args),png=renderer.PNGDataWithActions_;
        renderer.PNGDataWithActions_=fn=>({...png(fn),rows:s.thumb.data.rows,length:()=>s.large?34*1024*1024:310000});
        return renderer;
      };
      classes.SSScreenCaptureAbilityCheck.abilityCheck=()=>objc({isAbleToTakeScreenshots:()=>s.permitted});
      const app=classes.UIApplication.sharedApplication();
      app._accessibilityFrontMostApplication=()=>objc({bundleIdentifier:()=>s.app});
      classes.UIApplication.sharedApplication=()=>app;
      install?.(s,classes,objc);
    },...options});
  s.begin();s.action('long');
  assert.match(s.html,/function scrollMatch/);
  assert.equal(s.captures,1);assert(s.visible);
  assert(s.windowFrame[2]<=356 && s.windowFrame[3]===96);
  assert(s.gesture('HomeGesture'));
  let seq=0,id=0;
  s.command=(op,ms=op==='auto'?450:100)=>{s.title='Scroll:'+(++seq)+':'+op;s.tick(ms)};
  s.command('ready');
  assert.match(s.returns.at(-1),/scrollState\(0,0,"position"/);
  s.first=()=>{
    s.command('add',260);
    assert.match(s.returns.at(-1),/scrollState\(1,2556,"ready"/);
  };
  s.add=(delta,cut=495)=>{
    s.offset+=delta;
    s.command('add',260);
    if(!s.visible)throw Error(s.log.join('\n'));
    assert.match(s.returns.at(-1),/comparePages/);
    s.command('join:'+(++id)+':'+delta+','+cut);
    assert(s.log.at(-1).includes('接圖') || s.returns.at(-1).includes('limit'),s.log.join('\n'));
  };
  return s;
}
if(require.main!==module){module.exports={start,drive,until};return}
{
  const s=start();
  s.offset=1847;s.tick(16000);
  assert.equal(s.captures,1);
  s.command('done');s.command('undo');
  assert(!s.html.includes('data-long="yes"'));
  s.first();s.add(715);s.command('done',350);
  const rows=s.displayed.data.rows;
  assert.equal(rows.length,3271);
  assert(rows.every((v,y)=>v===(y<172?'header':y>=3271-150?'footer':1847+y)));
  assert.deepEqual(s.triggerStates,[false,false,false]);
}
for(const event of ['cancel','lock','denied','turn','disable']){
  const s=start();
  s.command('auto',60);
  if(event==='cancel')s.command('cancel',60);
  if(event==='lock')s.lockComplete();
  if(event==='denied')s.permitted=false;
  if(event==='turn')s.screen=[0,0,852,393];
  if(event==='disable')s.enable(false);
  s.tick(2800);assert.equal(s.captures,1,event);
  if(event==='denied'){
    assert.match(s.returns.at(-1),/0,0,"denied"/);
    s.permitted=true;s.first();s.command('cancel');
  }
  assert(!s.visible,event);
}
console.log('PASS position before first capture, no stale editor frame, first-shot policy and cancellation');
for(const action of ['save','both','copy','share','ocr']){
  const s=start();
  s.first();
  s.add(1073,615);s.add(924,844);s.add(1012,710);
  s.command('undo');s.offset-=1012;s.add(912,705);
  const total=height+s.offset;
  assert.deepEqual(s.triggerStates,[false,false,false,false,false,false]);
  assert.equal(s.sounds.length+s.photos.length+s.edits.length+s.writes.length,0);
  s.command('done',350);
  assert(s.html.includes('data-long="yes"'),s.log.join('\n'));
  assert.equal(s.displayed.data.height,total);
  const rows=s.displayed.data.rows;
  for(let y=0;y<total;y++)assert.equal(rows[y],y<172?'header':y>=total-150?'footer':y,'row '+y);
  s.action(action+':0,0,'+width+','+total);
  const img=s.photos[0]||s.writes[0]||s.shares[0];
  if(action==='ocr'){assert.equal(s.strings.length,1);assert(!img)}
  else assert.deepEqual(img.data.rows,rows);
  const save=action==='save'||action==='both';
  assert.equal(s.photos.length,Number(save));assert.equal(s.edits.length,Number(save));
  assert.equal(s.sounds.length,Number(save));
  if(save)assert.equal(s.edits[0],img);
  assert.equal(s.captures,6);
}
for(const event of ['cancel','lock','disable','denied','switch','turn','timeout','same','bad','budget']){
  const s=start();
  if(event==='cancel')s.command('cancel');
  else{
    s.first();
    s.command('add',60);
    assert(!s.visible);
    if(event==='lock')s.lockComplete();
    if(event==='disable')s.enable(false);
    if(event==='denied')s.permitted=false;
    if(event==='switch')s.app='test.other';
    if(event==='turn')s.screen=[0,0,852,393];
    s.tick(280);
    if(event==='timeout')s.tick(6000);
    if(event==='same')s.command('join:1:same');
    if(event==='bad')s.command('join:1:9999,5');
    if(event==='budget'){s.large=true;s.command('join:1:902,445')}
  }
  if(['timeout','same','bad','budget','denied'].includes(event)){
    assert.match(s.returns.at(-1),/scrollState\(1,2556,"(retry|same|overlap|limit|denied)"/);
    s.command('join:1:910,414');s.command('done',280);assert.equal(s.displayed.data.height,height);
    s.action('cancel');
  }
  s.tick(2100);
  assert(!s.visible);assert.equal(s.photos.length+s.reads+s.writes.length+s.edits.length,0);
  assert.equal(s.captures,event==='cancel'?1:['timeout','same','bad','budget'].includes(event)?3:2);
}
console.log('PASS scroll host, every stitched row, fixed bars, undo, 5 outputs, single preview, stale requests, lock, policy, budgets and app changes');

// Exercise the actual compiled auto state machine, substituting only the app
// scroll view and the WK image matcher. A new pulse requires a validated join.
function drive(kind='direct',source='system') {
  return start({},(s,classes,objc)=>{
    s.pulses=[];s.stops=[];s.step=900;
    const app=objc({bundleId:()=>kind==='other'?'other.app':s.app});
    const view=objc({
      application:()=>app,
      visibleFrame:()=>[0,90,393,650],
      isAutoscrolling:()=>kind==='in-use'||!!s.moving,
      canScrollInAtLeastOneDirection:()=>kind!=='static',
      autoscrollInDirection_:direction=>{
        s.pulses.push({direction,t:s.t});
        if(kind==='decline')return false;
        s.moving=true;return true;
      },
      pauseAutoscrolling:()=>{
        s.stops.push(s.t);
        s.moving=false;s.offset+=s.step;
      }
    });
    if(kind==='no-stop')delete view.pauseAutoscrolling;
    if(kind==='wrapper'){
      const raw=objc({});
      classes.AXUIElement=objc({scrollAncestorAtCoordinate_:()=>raw});
      classes.AXElement=objc({elementWithUIElement_:el=>el===raw?view:null});
    }else classes.AXUIElement=objc({scrollAncestorAtCoordinate_:point=>{
      s.point=point;s.targetRequestedWhileVisible=s.visible;return view;
    }});
    const spring=classes.UIApplication.sharedApplication();
    if(source==='bundleId')spring._accessibilityFrontMostApplication=()=>app;
    if(source==='late'){
      spring._accessibilityFrontMostApplication=()=>null;
      s.exposeApp=()=>{spring._accessibilityFrontMostApplication=()=>app};
    }
  });
}
function until(s,part,ms=3900) {
  for(let i=0;i<ms&&!s.returns.at(-1)?.includes(part);i+=50)s.tick(50);
  assert(s.returns.at(-1)?.includes(part),part+' missing: '+s.returns.slice(-3)+' '+s.log.slice(-3));
}
// With no identifiable owner both start buttons used to enter a synchronous
// chain of layout/AX calls while the toolbar was hidden. No such calls should
// occur, even while the user is scrolling or using manual Add afterwards.
for(const op of ['add','auto'])for(const owner of [null,'com.apple.springboard','missing']){
  const calls=[];
  const s=start({},(s,classes,objc)=>{
    const spring=classes.UIApplication.sharedApplication();
    s.lookups=0;
    if(owner==='missing')delete spring._accessibilityFrontMostApplication;
    else spring._accessibilityFrontMostApplication=()=>{
      s.lookups++;s.lookupVisible=s.visible;
      return owner?objc({bundleIdentifier:()=>owner}):null;
    };
    for(const name of ['FBSDisplayLayoutMonitorConfiguration','FBSDisplayLayoutMonitor',
                      'AXElement','AXUIElement']){
      Object.defineProperty(classes,name,{get(){calls.push(name);return null}});
    }
  });
  s.offset=413;
  s.command(op,75);assert(!s.visible);
  s.tick(140);assert(s.visible,op);
  assert.match(s.returns.at(-1),/1,2556,"manual"/);
  s.tick(32000);
  assert.equal(s.captures,2);assert(s.visible);
  s.add(914);s.add(802);
  s.command('done',350);
  assert.equal(s.displayed.data.height,4272);
  assert.equal(s.displayed.data.rows[380],413+380);
  assert.deepEqual(calls,[]);
  if(owner!=='missing'){assert.equal(s.lookups,1);assert(s.lookupVisible)}
  assert.equal(s.photos.length+s.writes.length,0);
}
for(const failure of ['lost','throw']){
  const s=start({},(s,classes,objc)=>{
    const factory=classes.SSScreenSnapshotter,original=factory.snapshotterForScreen_;
    factory.snapshotterForScreen_=screen=>s.badFrame?objc({takeScreenshot:()=>{throw Error()}}):original(screen);
  });
  s.command('add',60);
  assert(!s.visible);
  const delayed=s.timers.find(it=>it.at>s.t&&it.at<s.t+150&&!it.repeat);
  if(failure==='lost')delayed.at=Infinity;
  else s.badFrame=true;
  s.tick(1050);assert(s.visible);assert.match(s.returns.at(-1),/0,0,"retry"/);
  s.badFrame=false;s.first();
  if(failure==='lost')delayed.cb();
  assert(s.visible);assert.equal(s.captures,2);
}
for(const source of ['bundleId','late']){
  const s=drive('direct',source);
  if(source==='late'){
    s.command('auto');s.tick(1050);
    assert.match(s.returns.at(-1),/"manual",false,false/);
    assert.equal(s.pulses.length,0);
    s.exposeApp();
  }
  s.command('auto');assert(s.moving,source+' '+s.log.slice(-4));
  assert(s.targetRequestedWhileVisible);assert(!s.log.join('').includes(s.app));
  assert.equal(s.captures,2);
  s.app='another.app';s.tick(2600);
  assert.equal(s.stops.length,1);assert(!s.visible);assert.equal(s.captures,2);
}
{
  const s=drive();
  s.command('auto',220);assert(s.visible);
  s.command('stop');s.tick(3000);
  assert.equal(s.pulses.length,0);assert.equal(s.captures,2);
  assert.equal(s.targetRequestedWhileVisible,undefined);
}
console.log('PASS both starts without owner, no repeated probes, visible controls, timeout recovery, late owner and app changes');
for(const kind of ['direct','wrapper']){
  const s=drive(kind);s.command('auto');
  assert(s.moving,kind);
  if(kind==='direct')assert.deepEqual(Array.from(s.point),[393*.5,852*.42]);
  for(const [i,step] of [900,1062,0].entries()){
    s.step=step;
    until(s,'comparePages('+(i+1)+',');
    assert(!s.moving);assert.equal(s.stops.length,i+1);
    assert.equal(s.pulses[i].direction,4);
    assert.equal(s.stops[i]-s.pulses[i].t,[650,701,641][i]);
    s.tick(200);assert.equal(s.pulses.length,i+1);
    s.command('join:'+(i+1)+':'+(step?step+',617':'same'));
  }
  assert.match(s.returns.at(-1),/3,4518,"end",false,false/);
  s.tick(2000);assert.equal(s.captures,5);assert.equal(s.pulses.length,3);
  assert.deepEqual(s.triggerStates,[false,false,false,false,false]);
  s.command('done',320);assert.equal(s.displayed.data.height,4518);
  assert(s.displayed.data.rows.every((v,y)=>v===(y<172?'header':y>=4518-150?'footer':y)));
  assert.equal(s.photos.length+s.writes.length+s.sounds.length,0);
}
for(const event of ['stop','cancel','lock','disable','switch','turn','denied','done']){
  const s=drive();s.command('auto');assert(s.moving);
  if(event==='lock')s.lockComplete();
  else if(event==='disable')s.enable(false);
  else if(event==='switch')s.app='test.other';
  else if(event==='turn')s.screen=[0,0,852,393];
  else if(event==='denied')s.permitted=false;
  else s.command(event);
  s.tick(3000);
  assert(!s.moving,event);assert.equal(s.pulses.length,1);
  assert.equal(s.stops.length,1);assert.equal(s.captures,2);
  assert.equal(s.photos.length+s.writes.length+s.sounds.length,0);
  if(event==='done')assert(s.html.includes('data-long="yes"'));
  else if(event==='stop'||event==='denied')assert.match(s.returns.at(-1),/"(stopped|denied)",false,false/);
  else assert(!s.visible,event);
}
for(const kind of ['other','decline','in-use','static','no-stop']){
  const s=drive(kind);s.command('auto');
  assert.match(s.returns.at(-1),/"follow",false,true/);
  s.command('stop');s.tick(4000);
  assert.equal(s.captures,2);assert.equal(s.stops.length,0);
  assert.equal(s.pulses.length,kind==='decline'?1:0);
}
for(const kind of ['overlap','ambiguous','retry','stop','timeout','budget']){
  const s=drive();s.command('auto');until(s,'comparePages(1,');
  if(kind==='stop')s.command('stop');
  else if(kind==='timeout')s.tick(6000);
  else if(kind==='budget'){s.large=true;s.command('join:1:901,414')}
  else s.command('join:1:'+kind);
  s.command('join:1:901,414');s.tick(2000);
  assert.match(s.returns.at(-1),/1,2556,"(overlap|ambiguous|retry|stopped|limit)",(false|true),false/);
  assert.equal(s.pulses.length,1);assert.equal(s.captures,3);
}
{
  const s=drive();s.command('auto');
  until(s,'comparePages(1,');s.command('join:1:same');
  assert.match(s.returns.at(-1),/"follow",false,true/);
  s.command('done',400);s.tick(3000);assert.equal(s.captures,3);
}
{
  const s=start();s.command('auto');
  until(s,'observeScroll(1,');s.command('watch:1:same');
  s.offset=921;
  until(s,'observeScroll(2,');s.command('watch:2:moving');
  until(s,'observeScroll(3,');s.command('watch:3:still');
  until(s,'comparePages(4,');s.command('join:4:921,615');
  assert.match(s.returns.at(-1),/2,3477,"follow",false,true/);
  until(s,'observeScroll(5,');s.command('stop');
  s.command('watch:5:still');s.tick(3400);
  assert.deepEqual(s.triggerStates,[false,false,true,true,true,false,true]);
  assert.equal(s.photos.length+s.writes.length+s.sounds.length,0);
  s.command('done',320);assert.equal(s.displayed.data.height,3477);
}
{
  const s=start();s.command('auto');
  for(let i=1;i<22;i++){s.tick(740);s.command('watch:'+i+':same')}
  assert.match(s.returns.at(-1),/"idle",false,false/);
  const n=s.captures;s.tick(5000);assert.equal(s.captures,n);
}
for(const app of [null,'com.apple.springboard']){
  const s=start({},s=>s.app=app);
  s.command('auto');s.tick(5000);
  assert.match(s.returns.at(-1),/"manual",false,false/);assert.equal(s.captures,2);
}
console.log('PASS automatic stitching, bounded pulses, page end, follow mode, overlap failures, cancellation and foreground guards');
