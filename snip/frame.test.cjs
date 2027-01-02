// Render the packaged selection layer, then exercise the real WebKit-to-host
// packets. An animated preview must never become part of the exported ink.
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {chromium,webkit}=require('playwright');
const {PNG}=require('pngjs');
const simulate=require('./test.cjs');
const {start}=require('./scroll-host.test.cjs');
const pref=require('./build.cjs')().prefs.find(p=>p.key==='frameStyle');
const styles=['default','neon','rainbow','comet','ripple','ants'];
assert.equal(pref.default,pref.options[0]);
assert.equal(pref.options.length,styles.length);
const decodeInk=encoded=>{
  const {width,height,data}=PNG.sync.read(Buffer.from(encoded,'base64'));
  return {width,height,ink:data};
};
function host(frameStyle,captureMode){
  const s=simulate({frameStyle,captureMode,material:'glass',renderer:'ok',decodeInk,presentation:'direct'});
  s.begin();return s;
}
for(const value of [undefined,'unknown','"><script>invalid</script>']){
  assert(host(value).html.includes('data-frame="default"'));
}
const live=host(pref.default);
live.action('cancel');live.frameStyle=pref.options[2];live.change();live.begin();
assert(live.html.includes('data-frame="rainbow"'));
const long=start({frameStyle:pref.options[3],captureMode:'長截圖 / Scroll'});
long.first();long.add(805);long.command('done',350);
assert(long.html.includes('data-frame="comet"')&&long.html.includes('data-long="yes"'));

const references=new Map();
async function drag(page,x,y,X,Y,check){
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(X,Y,{steps:2});
  if(check)await check();
  await page.mouse.up();
}
async function sample(page,time){
  // Pin the CSS clock while keeping the actual browser's rendering engine.
  const loops=await page.evaluate(ms=>{
    let count=0;
    for(const a of document.getAnimations()){
      if(a.effect.getTiming().iterations===Infinity){count++;a.pause();a.currentTime=ms}
      else a.finish();
    }
    return count;
  },time);
  const {width,height,data}=PNG.sync.read(await page.screenshot());
  return {width,height,data,loops};
}
async function verifyEffect(page,style,full){
  const box=await page.locator('#box').boundingBox();
  const a=await sample(page,180),b=await sample(page,790);
  const active=style!=='default';
  assert.equal(a.loops>0,active,style);
  let changed=0;
  // The translucent size label outside the crop also reflects the neon
  // glow. Inspect the actual selection, including the pixels at its edges.
  for(let y=box.y;y<box.y+box.height;y++)for(let x=box.x;x<box.x+box.width;x++){
    const i=(y*a.width+x)*4;
    if(a.data.readUInt32BE(i)===b.data.readUInt32BE(i))continue;
    changed++;
    const dist=Math.min(Math.abs(x-box.x),Math.abs(y-box.y),
      Math.abs(x-box.x-box.width),Math.abs(y-box.y-box.height));
    assert(dist<=25,'unexpected animation at '+[x,y,dist,a.data.readUInt32BE(i).toString(16),b.data.readUInt32BE(i).toString(16)]);
  }
  assert(active?changed>60:changed===0,style+' full='+full+' changed pixels='+changed);
  assert.equal(await page.locator('#box i:visible').count(),full?0:8);
  assert(await page.locator('#ink').isHidden());
}
async function exportsFor(page,style,full,frameStyle,marked){
  const crop=full?'0,0,1179,2556':'150,630,840,570';
  for(const action of ['copy','save','both']){
    await page.evaluate(action=>{window.packet='';window.tool(action)},action);
    const s=host(frameStyle);
    if(marked){
      const packet=await page.evaluate(()=>window.packet);
      const [,cmd,rect,encoded]=packet.split(':');
      assert.equal(cmd,action);assert.equal(rect,crop);
      const hash=createHash('sha256').update(encoded).digest('hex');
      if(!references.has(full))references.set(full,hash);
      assert.equal(hash,references.get(full),'identical annotation in every style');
      s.post(packet);s.tick(500);
    }else{
      const title=await page.title();
      assert(title.endsWith(':'+action+':'+crop),title);
      s.title=title;s.tick(500);
    }
    assert.equal(s.captures,1);
    assert.equal(s.photos.length,Number(action!=='copy'));
    assert.equal(s.writes.length,Number(action!=='save'));
    if(action==='both')assert.equal(s.photos[0],s.writes[0]);
    if(action!=='copy')assert.equal(s.edits[0],s.photos[0]);
    const image=(s.photos[0]||s.writes[0]).data;
    const [x,y,w,h]=crop.split(',').map(Number);
    assert.deepEqual([image.width,image.height],[w,h]);
    assert.deepEqual(image.first,[x,y]);
    assert.equal(!!image.ink,marked);
    if(marked){
      let colored=0;
      for(let i=3;i<image.ink.length;i+=4)if(image.ink[i]){
        colored++;
        const x=(i>>2)%w,y=Math.floor((i>>2)/w);
        assert(x>w*.1&&x<w*.9&&y>h*.1&&y<h*.9,'only the test stroke may be visible');
      }
      assert(colored>0);
    }
    await page.evaluate(()=>window.resumeEditor(''));
  }
}
async function run(browser,index,full){
  const frameStyle=pref.options[index],style=styles[index];
  const s=host(frameStyle,full?'全螢幕 / Full screen':'區域 / Region');
  const page=await browser.newPage({viewport:{width:393,height:852},reducedMotion:'no-preference',hasTouch:true,isMobile:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(3800);
  await page.setContent(s.html);
  await page.addStyleTag({content:'body{background:#23324a}'});
  await page.evaluate(()=>{window.webkit={messageHandlers:{snipInk:{postMessage:v=>window.packet=v}}}});
  const box=page.locator('#box');
  assert.equal(await box.getAttribute('data-frame'),style);
  if(!full){
    assert(await box.isHidden());
    await drag(page,40,200,300,370,async()=>{
      assert.deepEqual(await box.boundingBox(),{x:40,y:200,width:260,height:170});
      const anim=await page.evaluate(()=>document.getAnimations().some(a=>a.effect.getTiming().iterations===Infinity));
      assert.equal(anim,index>0);
    });
    await drag(page,300,370,320,390);
    await drag(page,170,280,180,290);
    assert.deepEqual(await box.boundingBox(),{x:50,y:210,width:280,height:190});
  }else assert.deepEqual(await box.boundingBox(),{x:0,y:0,width:393,height:852});
  await verifyEffect(page,style,full);
  await exportsFor(page,style,full,frameStyle,false);
  await page.evaluate(()=>window.tool('pen'));
  assert(await page.locator('#frameArt').isHidden());
  const r=await box.boundingBox();
  await drag(page,r.x+r.width*.3,r.y+r.height*.35,r.x+r.width*.7,r.y+r.height*.65);
  await page.locator('#done').tap();
  assert(await page.locator('#ink').isVisible());
  await exportsFor(page,style,full,frameStyle,true);
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await page.evaluate(()=>document.getAnimations().some(a=>a.effect.getTiming().iterations===Infinity)),false);
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('PASS',style,full?'full':'region','motion and reduced motion, clean save, copy, both with and without ink');
}
(async()=>{
  const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
  try{
    for(const full of [false,true])for(const i of styles.keys())await run(browser,i,full);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
