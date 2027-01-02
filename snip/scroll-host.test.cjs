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
function start(options={}){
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
    },...options});
  s.begin();s.action('long');
  assert.match(s.html,/function scrollMatch/);
  assert.equal(s.captures,1);assert(s.visible);
  assert(s.windowFrame[2]<=356 && s.windowFrame[3]===96);
  assert(s.gesture('HomeGesture'));
  let seq=0,id=0;
  s.command=(op,ms=100)=>{s.title='Scroll:'+(++seq)+':'+op;s.tick(ms)};
  s.command('ready');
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
for(const action of ['save','both','copy','share','ocr']){
  const s=start();
  s.add(1073,615);s.add(924,844);s.add(1012,710);
  s.command('undo');s.offset-=1012;s.add(912,705);
  const total=height+s.offset;
  assert.deepEqual(s.triggerStates,[false,false,false,false,false]);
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
  assert.equal(s.captures,5);
}
for(const event of ['cancel','lock','disable','denied','switch','turn','timeout','same','bad','budget']){
  const s=start();
  if(event==='cancel')s.command('cancel');
  else{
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
  assert.equal(s.captures,['timeout','same','bad','budget'].includes(event)?2:1);
}
console.log('PASS scroll host, every stitched row, fixed bars, undo, 5 outputs, single preview, stale requests, lock, policy, budgets and app changes');
