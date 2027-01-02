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
  const s=simulate({renderer:'ok',material:'glass',presentation:'direct',model:'iPhone17,3',
    preview:target=>'png'+target.size.join('x'),
    onDraw:([x,y,w,h],size,out,src)=>{
      if(src?.rows && !x && !y && h===size[1] && w===size[0] && h<src.rows.length){
        out.rows=Array.from({length:h},(_,i)=>src.rows[Math.floor((i+.5)*src.rows.length/h)]);
        return;
      }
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
        renderer.PNGDataWithActions_=fn=>{
          const data=png(fn),rows=s.thumb.data.rows;
          return objc({...data,rows,length:()=>s.large?34*1024*1024:310000,
            isEqualToData_:other=>rows.join()===other.rows.join()});
        };
        return renderer;
      };
      classes.SSScreenCaptureAbilityCheck.abilityCheck=()=>objc({isAbleToTakeScreenshots:()=>s.permitted});
      const app=classes.UIApplication.sharedApplication();
      app._accessibilityFrontMostApplication=()=>objc({bundleIdentifier:()=>s.app});
      classes.UIApplication.sharedApplication=()=>app;
      s.previewSizes=[];
      ui.ss_imageFromImageSurface_=surface=>{
        assert.equal(surface,s.env.imageSurface());
        const img=s.env.image, pixels=img.data;
        s.previewSizes.push([pixels.width,pixels.height]);
        const fault=pixels.height<=options.surfaceLimit?null:options.surface;
        if(fault==='missing')return null;
        const rows=fault==='blank'?pixels.rows.map(()=>0):pixels.rows;
        return ui.imageWithCGImage_scale_orientation_({...pixels,rows,
          height:fault==='short'?height:pixels.height},img.scale(),0);
      };
      install?.(s,classes,objc);
    },...options});
  const direct=options.captureMode==='長截圖 / Scroll';
  const activate={'動作按鈕 / Action Button':s.hold,'相機控制 / Camera Control':s.clickCamera,'三按側鍵 / Triple-click':s.triple};
  (activate[options.trigger]||s.press)();s.tick(400);
  if(!direct)s.action('long');
  assert.match(s.html,/function scrollMatch/);
  assert.equal(s.captures,direct?0:1);assert(s.visible);
  assert(s.windowFrame[2]<=356 && s.windowFrame[3]===96);
  assert(s.gesture('HomeGesture'));
  let seq=0,id=0;
  s.command=(op,ms=100)=>{s.title='Scroll:'+(++seq)+':'+op;s.tick(ms)};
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
if(require.main!==module){module.exports={start};return}
for(const trigger of [undefined,'三按側鍵 / Triple-click','動作按鈕 / Action Button','相機控制 / Camera Control']){
  for(const mode of ['cancel','region','full','start']){
    const s=start({trigger,captureMode:'長截圖 / Scroll'});
    s.offset=237;s.tick(5000);
    assert.equal(s.captures,0);assert.equal(s.nativeCamera.length,0);assert(s.html.includes('data-direct="yes"'));
    if(mode==='start'){
      s.first();s.add(914);s.command('done',350);
      assert.equal(s.captures,2);assert.equal(s.displayed.data.height,3470);
      assert.equal(s.displayed.data.rows[400],637);assert(s.html.includes('data-long="yes"'));
    }else{
      s.command(mode,350);assert.equal(s.captures,mode==='cancel'?0:1);
      if(mode!=='cancel'){
        assert(s.html.includes('data-full="'+(mode==='full'?'yes':'no')+'"'));
        assert.equal(s.displayed.data.rows[400],637);
      }
    }
    assert.equal(s.photos.length+s.writes.length+s.strings.length+s.edits.length,0);
    assert(s.triggerStates.every(v=>!v));
  }
}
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
  s.command('add',60);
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
{
  const s=start({},(s,classes)=>{
    const load=classes.CIImage.imageWithData_;
    classes.CIImage.imageWithData_=data=>s.failStitch?null:load(data);
  });
  s.first();s.add(715);
  s.failStitch=true;s.command('done',350);
  assert.match(s.returns.at(-1),/scrollState\(2,3271,"finishFailed"/);
  assert(s.visible);
  s.failStitch=false;s.command('done',350);
  assert.equal(s.displayed.data.height,3271);assert.equal(s.captures,3);
}
for(const action of ['save','both','copy','share','ocr','translate']){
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
  if(action==='ocr'||action==='translate'){
    assert.equal(s.strings.length,Number(action==='ocr'));assert(!img);
    assert.deepEqual(s.ocr[0].rows,rows);
  }
  else assert.deepEqual(img.data.rows,rows);
  const save=action==='save'||action==='both';
  assert.equal(s.photos.length,Number(save));assert.equal(s.edits.length,Number(save));assert(!s.thumbnail);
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
console.log('PASS scroll host, every stitched row, fixed bars, undo, 6 actions, single preview, stale requests, lock, policy, budgets and app changes');

// A missing foreground identifier must not prevent explicit captures or
// cause repeated lookups, accessibility calls, or captures while idle.
for(const owner of [null,'com.apple.springboard','missing']){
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
  s.command('add',75);assert(!s.visible);
  s.tick(140);assert(s.visible);
  assert.match(s.returns.at(-1),/1,2556,"ready"/);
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
{
  const s=start();
  for(const cmd of ['auto','watch:1:still','stop'])s.command(cmd);
  s.tick(6000);assert.equal(s.captures,1);
  s.first();s.offset=900;
  s.command('auto');s.tick(32000);
  assert.equal(s.captures,2);assert(s.visible);
  s.command('cancel');
}
console.log('PASS no implicit shots, removed commands ignored, visible controls and timeout recovery');

// A good full-size image follows exactly the ordinary screenshot handoff.
for(const [action,steps] of [
  ['save',[1093,1366,1028,1215]],
  ['both',[1346,1314,1081,1704,1384]],
  ['save',[1550,1529,1311,1398,1512,1530]]
]){
  const s=start({nativeMarkup:'nav',photoResult:'pending'});
  s.first();for(const step of steps)s.add(step);
  const h=height+s.offset;
  s.command('done',350);
  s.action(action+':0,0,'+width+','+h);
  assert(!s.sent&&!s.thumbnail&&!s.markupImage);
  s.photoDone();s.photoDone();s.tick(750);
  const output=s.photos[0];
  assert(s.systemVisible&&!s.thumbnail&&!s.markupImage,s.log.join('\n'));
  assert.deepEqual(s.pixelSize,[width,h]);assert.equal(s.imageScale,output.scale());
  assert.equal(s.mode,s.preheated);assert(s.skipSound);assert(!s.autosave);
  assert.equal(s.sent.image,output);assert.equal(s.edits.length,1);
  assert.equal(s.edits[0].data.rows[4500],4500);
  if(action==='both')assert.equal(s.writes[0],output);
  assert.equal(s.captures,steps.length+2);assert.equal(s.reads,0);
  assert.equal(s.photos.length,1);assert.equal(s.sounds.length,1);
}
// Replay all three stitches from the device log. Simulate different
// readback failures above a test threshold and verify the entire frame.
const five=[1485,1670,1671,1312],nine=[1757,1780,66,983,1397,1273,1356,1228];
for(const [steps,h,surface,action] of [
  [[1500,1825],5881,'blank','both'],
  [five,8694,'blank','both'],
  [five,8694,'short','save'],
  [nine,12396,'missing','both'],
  [nine,12396,'blank','save']
]){
  const s=start({surface,surfaceLimit:8192,photoResult:'pending',captureMode:'長截圖 / Scroll'});
  s.first();for(const step of steps)s.add(step);
  s.command('done',350);
  assert.equal(s.displayed.data.height,h);
  s.action(action+':0,0,'+width+','+h);
  assert.equal(s.previewSizes.length,0);
  s.photoDone();s.photoDone();s.tick(1200);
  assert(s.systemVisible&&!s.thumbnail&&!s.markupImage,s.log.join('\n'));
  const output=s.photos[0],editor=s.sent.image;
  assert.equal(s.photos.length,1);assert.equal(s.edits.length,1);assert.equal(s.sounds.length,1);
  assert.equal(s.writes.length,Number(action==='both'));if(s.writes.length)assert.equal(s.writes[0],output);
  assert.equal(s.captures,steps.length+1);assert.equal(s.reads,0);
  assert(s.skipSound&&!s.autosave);assert.equal(s.mode,s.preheated);
  assert.equal(output.data.width,width);assert.equal(output.data.height,h);
  assert.equal(editor.scale(),output.scale());assert.equal(s.imageScale,editor.scale());
  if(h===5881){
    assert.equal(editor,output);assert.deepEqual(s.previewSizes,[[width,h]]);
  }else{
    const w=Math.round(width*5760/h);
    assert.deepEqual(s.previewSizes,[[width,h],[w,5760]]);
    assert.deepEqual(s.pixelSize,[w,5760]);
    assert.equal(editor.data.width,w);assert.equal(editor.data.height,5760);
    assert.equal(editor.data.rows[0],'header');assert.equal(editor.data.rows.at(-1),'footer');
    assert(editor.data.rows.every((v,y)=>v===output.data.rows[Math.floor((y+.5)*h/5760)]));
    assert(s.log.some(line=>line.includes({blank:'取樣不符',missing:'無法讀回影像',short:'讀回尺寸不符'}[surface])));
  }
}
for(const windowDelay of [null,1300,120]){
  const valid=windowDelay!==120;
  const s=start({surface:'blank',surfaceLimit:valid?8192:0,windowDelay});
  s.first();for(const step of five)s.add(step);
  s.command('done',350);
  s.action('save:25,200,1100,8200');s.tick(1000);
  assert.equal(s.previewSizes.length,2);assert(s.thumbnail && !s.systemVisible);
  assert.equal(s.edits.length,Number(valid));assert.equal(s.photos.length,1);
  assert.equal(s.photos[0].data.rows[0],200);assert.equal(s.photos[0].data.rows.at(-1),8399);
  if(valid)assert.equal(s.sent.image.data.rows[0],200);
  if(windowDelay===1300){
    s.tick(500);assert(s.systemVisible && !s.visible);
  }else{
    s.buttons.at(-1).tap();s.tick(400);
    assert.equal(s.displayed,s.photos[0]);assert.equal(s.displayed.data.height,8200);
    s.action('cancel');
  }
  assert.equal(s.edits.length,Number(valid));assert.equal(s.photos.length,1);
  assert.equal(s.sounds.length,1);assert.equal(s.captures,6);
}
console.log('PASS 5881/8694/12396px native editor copies, full-size saved pixels, one handoff, rejected and late previews');
for(const options of [{surface:'blank'},{surface:'short'},{surface:'missing'},
                      {presentation:'noSurface'},{windowDelay:null},{presentation:'service'}]){
  const s=start({...options,nativeMarkup:'nav'});
  s.first();s.add(1000);s.add(1050);s.command('done',350);
  s.action('save:0,0,1179,4606');s.tick(1100);
  assert.equal(s.edits.length,options.windowDelay===null?1:0);
  assert(s.visible && s.thumbnail && !s.systemVisible);
  const small=s.thumbnail.data;
  assert(small.height<=504 && small.width>0 && small.height>0);
  assert(Math.abs(small.width-width*small.height/4606)<1);
  assert.equal(small.rows[0],'header');assert.equal(small.rows.at(-1),'footer');
  const mid=Math.floor(small.height/2);
  assert.equal(small.rows[mid],Math.floor((mid+.5)*4606/small.height));
  const button=s.buttons.at(-1);button.tap();button.tap();s.tick(400);
  assert(s.visible && s.html.includes('data-long="yes"'));
  assert(!s.markupImage);assert.equal(s.windowLevel,2001);
  assert.equal(s.displayed,s.photos[0]);assert.equal(s.photos.length,1);
  assert.equal(s.captures,4);assert.equal(s.sounds.length,1);
  s.action('cancel');
}
for(const event of ['timeout','swipe','lock','disable','error']){
  const s=start({surface:'blank',nativeMarkup:'nav',photoResult:event==='error'?'error':'success'});
  s.first();s.add(1093);s.command('done',350);
  s.action('save:0,0,1179,3649');
  if(event==='error'){
    assert(!s.thumbnail&&!s.sounds.length);s.action('cancel');continue;
  }
  const button=s.buttons.at(-1);
  if(event==='swipe')button.swipe.fire();
  if(event==='lock')s.lockComplete();
  if(event==='disable')s.enable(false);
  s.tick(6000);button.tap();
  assert(!s.visible&&!s.markupImage);
  assert.equal(s.photos.length,1);assert.equal(s.captures,3);
}
for(const surface of ['valid','blank']){
  const s=start({surface,nativeMarkup:'builtIn'});
  s.first();s.add(900);s.command('done',350);
  s.action('both:47,239,810,2950');s.tick(400);
  const img=s.photos[0];
  assert.equal(img,s.writes[0]);
  assert.deepEqual(s.pixelSize,[810,2950]);
  assert.equal(img.data.width,810);assert.equal(img.data.height,2950);
  if(surface==='valid'){
    assert.equal(s.sent.image,img);assert(!s.thumbnail);
  }else{
    assert.equal(s.thumbnail.data.rows[0],239+Math.floor(.5*2950/s.thumbnail.data.height));
    s.buttons.at(-1).tap();s.tick(150);assert.equal(s.displayed,img);
  }
}
console.log('PASS full-resolution system handoff, mismatched and blank previews, cropped long saves and local editor fallback');
