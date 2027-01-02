// Run after build.cjs with Playwright and pngjs. The browser renders actual
// touch edits. The host simulator exercises the packaged script, not a copy.
const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const useWebKit=process.argv.includes('--webkit');
const {PNG}=require('pngjs');
const simulate=require('./test.cjs');
const decodeInk=encoded=>{
  const {width,height,data}=PNG.sync.read(Buffer.from(encoded,'base64'));
  return {width,height,ink:data};
};
function preview({size:[width,height]}){
  assert(height===192 || (width<=320 && height<=1536));
  const png=new PNG({width,height});
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    png.data.set([x*2,y,157,255],4*(y*width+x));
  }
  return PNG.sync.write(png).toString('base64');
}
const host=()=>simulate({renderer:'ok',material:'glass',decodeInk,preview});
async function drag(page,x,y,X,Y){
  await page.mouse.move(x,y);await page.mouse.down();
  await page.mouse.move(X,Y,{steps:4});await page.mouse.up();
}
async function screen(browser,width,height,full){
  const initial=host();initial.begin();
  const page=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:useWebKit,reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(!r.url().startsWith('data:'))errors.push(r.url())});
  page.setDefaultTimeout(2800);
  await page.setContent(initial.html);
  await page.evaluate(()=>{window.webkit={messageHandlers:{snipInk:{postMessage:v=>window.packet=v}}}});
  const tap=id=>page.locator('#'+id).tap();
  const tool=id=>page.evaluate(id=>window.tool(id),id);
  const box=()=>page.locator('#box').boundingBox();
  assert(!await page.locator('#tools').isVisible());
  if(full)await tool('full');
  else await drag(page,40,180,340,550);
  const crop=await box();
  assert(await page.locator('#tools').isVisible());
  await tap('pen');
  assert.match(await page.title(),/:layout:.*?,0,0,0,0,0,0,0,0,[01],1$/);
  const r=await box(), x=n=>r.x+r.width*n, y=n=>r.y+r.height*n;
  assert(r.x>=0&&r.y>=0&&x(1)<=width&&y(1)<=height);
  for(const selector of ['#history','#tools','#palette']){
    const a=await page.locator(selector).boundingBox();
    assert(a.x>=0&&a.y>=0&&a.x+a.width<=width&&a.y+a.height<=height,selector);
    assert(a.y+a.height<=r.y||a.y>=y(1),selector+' obscures image');
  }
  // WebKit dispatches integral pointer coordinates. Compute the expected
  // image-space geometry from the same locations on every rendering engine.
  const X=n=>Math.round(x(n)),Y=n=>Math.round(y(n));
  const ux=n=>(X(n)-r.x)/r.width,uy=n=>(Y(n)-r.y)/r.height;
  const move=(a,b,c,d)=>drag(page,X(a),Y(b),X(c),Y(d));
  const pixel=(u,v)=>page.evaluate(([u,v])=>{
    const canvas=document.querySelector('#ink');
    return Array.from(canvas.getContext('2d').getImageData(Math.floor(u*canvas.width),Math.floor(v*canvas.height),1,1).data);
  },[u,v]);
  const exact=()=>page.evaluate(()=>document.querySelector('#ink').toDataURL());
  const count=()=>page.evaluate(()=>{
    const c=document.querySelector('#ink'),pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    let n=0;for(let i=3;i<pixels.length;i+=4)if(pixels[i])n++;
    return n;
  });
  // A stroke leaving the crop must terminate at its edge.
  if(useWebKit)await drag(page,x(.12),y(.06),x(1)+6,y(.06));
  else{
    const client=await page.context().newCDPSession(page);
    const send=(type,touchPoints)=>client.send('Input.dispatchTouchEvent',{type,touchPoints});
    await send('touchStart',[{x:x(.12),y:y(.06)}]);
    await send('touchMove',[{x:x(1)+6,y:y(.06)}]);
    await send('touchEnd',[]);
  }
  assert.deepEqual(await pixel(.995,.06),[255,71,76,255]);
  await tap('undo');assert(!await page.locator('#ink').isVisible());
  await tap('redo');assert.deepEqual(await pixel(.5,.06),[255,71,76,255]);
  await tap('shape');
  const pick=i=>page.locator('#colors button').nth(i).tap();
  await pick(1);await tap('rectangle');await move(.12,.14,.32,.23);
  assert.deepEqual(await pixel(ux(.32),.19),[255,207,56,255]);
  assert.deepEqual(await pixel(.20,uy(.23)),[255,207,56,255]);
  // Drag the opposite way to create a tall, narrow rectangle independently.
  await move(.28,.55,.21,.32);
  assert.deepEqual(await pixel(ux(.21),.45),[255,207,56,255]);
  assert.deepEqual(await pixel(.25,uy(.55)),[255,207,56,255]);
  assert.equal((await pixel(.25,.45))[3],0);
  await pick(2);await tap('arrow');await move(.44,.17,.80,.30);
  assert.deepEqual(await pixel((ux(.44)+ux(.80))/2,(uy(.17)+uy(.30))/2),[57,216,131,255]);
  await pick(3);await tap('ellipse');await move(.90,.52,.47,.36);
  assert.deepEqual(await pixel((ux(.9)+ux(.47))/2,uy(.36)),[38,186,255,255]);
  assert.equal((await pixel(.685,.44))[3],0);
  const shapes=await count();
  await tap('text');
  await page.touchscreen.tap(x(.12),y(.58));
  assert.deepEqual(errors,[]);
  assert(await page.locator('#compose').isVisible());
  assert.equal(await page.evaluate(()=>document.activeElement.id),'draft');
  await page.locator('#draft').fill('測試 A');
  await tap('applyText');
  assert(await count()>shapes);
  const name=()=>page.locator('#textBox').boundingBox();
  const before=await name();
  await tap('larger');await tap('larger');await pick(5);
  const bigger=await name();assert(bigger.width>before.width);
  const dx=r.width*.22,dy=r.height*.074;
  await drag(page,bigger.x+4,bigger.y+4,bigger.x+4+dx,bigger.y+4+dy);
  const after=await name();
  assert(Math.abs(after.x-bigger.x-dx)<2&&Math.abs(after.y-bigger.y-dy)<2);
  await tap('editText');await page.locator('#draft').fill('測試 B');
  await tap('applyText');
  const changed=await exact();
  await tap('deleteText');assert.equal(await count(),shapes);
  await tap('undo');assert(await exact()===changed,'restore text');
  await tap('mosaic');
  initial.title=await page.title();
  assert.match(initial.title,/:mosaic:/);
  initial.tick(75);
  assert(initial.panels.every(p=>!p.active));
  assert.equal(initial.captures,1);
  const code=initial.returns.at(-1);
  assert.match(code,/^window.loadMosaic\("data:image\/png;base64,/);
  await page.evaluate(code);
  await page.waitForFunction(()=>document.querySelector('#hint').textContent.includes('拖曳'));
  await move(.92,.94,.09,.81);
  const mask=await page.evaluate(()=>{
    const c=document.querySelector('#ink'),g=c.getContext('2d');
    const d=g.getImageData(.11*c.width,.83*c.height,.79*c.width,.09*c.height).data;
    const colors=new Set();
    for(let i=0;i<d.length;i+=4){
      if(d[i+3]!==255||d[i+2]!==157)return null;
      colors.add(d[i]+d[i+1]*256);
    }
    return colors.size;
  });
  assert(mask>2&&mask<400,'blocks must be opaque and coarsened: '+mask);
  const visible=await exact();
  await tap('done');
  assert.deepEqual(await box(),crop);
  assert(await exact()===visible,'finishing preserves the preview');
  const {width:w,height:h,ink}=decodeInk(visible.split(',')[1]);
  const rect=full?[0,0,1179,2556]:[120,540,900,1110];
  assert.deepEqual([w,h],rect.slice(2));
  await page.evaluate(()=>document.querySelector('#ink').dispatchEvent(new Event('contextlost')));
  await tool('save');
  assert.equal(await page.evaluate(()=>window.packet),undefined);
  assert.match(await page.locator('output').textContent(),/無法輸出標註/);
  await page.evaluate(()=>document.querySelector('#ink').dispatchEvent(new Event('contextrestored')));
  for(const action of ['save','both','copy','share','ocr','translate']){
    await tool(action);
    const msg=await page.evaluate(()=>window.packet);
    assert.equal(msg.split(':').slice(1,3).join(':'),action+':'+rect.join());
    const s=host();s.begin();s.post(msg);s.tick(650);
    await page.evaluate(s.returns.find(code=>code.startsWith('window.inkAccepted(')));
    assert.equal(s.captures,1);
    assert.equal(s.photos.length,Number(['save','both'].includes(action)));
    assert.equal(s.writes.length,Number(['copy','both'].includes(action)));
    assert.equal(s.shares.length,Number(action==='share'));
    if(action==='both')assert.equal(s.photos[0],s.writes[0]);
    const out=s.ocr[0]||(s.photos[0]||s.writes[0]||s.shares[0]).data;
    assert.deepEqual([out.width,out.height],[w,h]);
    assert.deepEqual(out.first,rect.slice(0,2));
    // Google takes a small local color sample after rendering the OCR input.
    assert.deepEqual(s.draws.at(action==='translate'?-2:-1),[0,0,w,h]);
    assert(out.ink.equals(ink),'export must use preview pixels');
    await page.evaluate(()=>window.resumeEditor(''));
  }
  if(!full){
    // Verify the title-only path and that switching modes keeps the marks at
    // the same absolute image coordinates, not the same fractional positions.
    await tool('full');
    assert.deepEqual(await pixel((120+450)/1179,(540+67)/2556),[255,71,76,255]);
    await tool('region');assert(await exact()===visible,'restore selection');
    await page.evaluate(()=>{window.webkit.messageHandlers.snipInk.postMessage=()=>{}});
    await tool('copy');
    await page.waitForFunction(()=>document.title.includes(':ink:'));
    let chunks=0;
    const s=simulate({classesAvailable:false,renderer:'ok',decodeInk});s.begin();
    do{
      s.title=await page.title();assert.match(s.title,/:ink:/);
      s.tick(60);chunks++;
      const code=s.returns.at(-1);
      if(!code.startsWith('window.nextInk('))break;
      await page.evaluate(code);
    }while(chunks<100);
    s.tick(600);
    assert(chunks>=2);assert(s.writes[0].data.ink.equals(ink));
    await page.evaluate(()=>window.resumeEditor(''));
    await tool('reset');assert(!await page.locator('#tools').isVisible());
    await tool('full');await tool('copy');assert.match(await page.title(),/:copy:0,0,1179,2556$/);
  }
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('PASS',full?'full':'region',width,height,'pen, free rectangles, arrow, ellipse, text, mosaic, history, lossless preview to all six actions');
}
(async()=>{
  const browser=useWebKit?await webkit.launch():await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
  try{
    await screen(browser,393,852,false);
    await screen(browser,393,852,true);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
