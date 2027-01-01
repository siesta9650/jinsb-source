// Run after build.cjs. Exercise both host transports with actual browser UI
// and simulated UIKit. A hardware check is still needed for keyboard visibility.
const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const simulate=require('./test.cjs');

async function run(browser,bridge,mode){
  const s=simulate({renderer:'ok',textInput:mode,classesAvailable:bridge,material:bridge?'glass':null});
  s.begin();
  const page=await browser.newPage({viewport:{width:393,height:852},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  const errors=[];
  page.setDefaultTimeout(3000);
  page.on('pageerror',err=>errors.push(err.message));
  await page.setContent(s.html);
  await page.evaluate(useBridge=>{
    window.messages=[];
    if(useBridge)window.webkit={messageHandlers:{snipInk:{postMessage:v=>window.messages.push(v)}}};
  },bridge);
  const flush=async()=>{
    for(let i=0;i<3;i++){
      const messages=await page.evaluate(()=>window.messages.splice(0));
      s.title=await page.title();
      for(const msg of messages)s.post(msg);
      s.tick(65);
      if(!s.returns.length)break;
      for(const script of s.returns.splice(0))await page.evaluate(script);
    }
  };
  const el=id=>page.locator('#'+id);
  const tap=async id=>{await el(id).tap();await flush()};
  const key=async name=>{await el('pad').getByRole('button',{name,exact:true}).tap();await flush()};
  const draft=()=>el('draft').inputValue();
  const checkFrame=async()=>{
    const rect=await el('draft').evaluate(f=>{
      const r=f.getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(Math.round);
    });
    assert.deepEqual(s.field.frame,rect);
  };
  await page.evaluate(()=>window.tool('full'));await flush();
  await tap('text');
  const begin=async()=>{await page.touchscreen.tap(143,240);await flush()};
  await begin();
  if(mode==='unavailable'){
    assert(await el('draft').isVisible());
    await tap('switchKeys');await key('a');await key('b');await tap('applyText');
    assert(await el('textBox').isVisible());
    assert.deepEqual(errors,[]);await page.close();return;
  }
  assert(s.field.mounted);
  await checkFrame();
  assert.equal(s.field.value,'');
  assert.equal(s.pasteReads,0);
  s.tick(800);
  assert.equal(s.field.focused,mode!=='denied');
  assert.equal(s.focusAttempts,mode===true?1:2);
  assert(s.log.some(v=>v.includes('鍵盤高度 '+(mode==='denied'?0:325))));
  if(mode==='denied'){
    await flush();await flush();
    assert(!s.field.mounted);assert(await el('pad').isVisible());
    await key('a');await tap('switchKeys');
    assert(s.field.mounted);assert.equal(s.field.value,'a');
  }
  const label='愛音 🎸\n");window.unexpected=1;//';
  s.field.value=label;s.field.composition='爽世';
  await tap('applyText');
  assert(!s.field.mounted&&!s.field.focused);
  assert(await el('textBox').isVisible());
  assert.equal(await page.evaluate(()=>window.unexpected),undefined);
  await tap('editText');
  assert.equal(s.field.value,label+'爽世');
  assert.deepEqual(s.field.range,[s.field.value.length,0]);
  s.field.value='取消的文字';
  await tap('discardText');assert(!s.field.mounted);
  await tap('editText');assert.equal(s.field.value,label+'爽世');
  s.field.value='長'.repeat(241);
  await tap('applyText');assert(s.field.mounted);
  assert.match(await el('textWarning').textContent(),/240/);
  s.field.value='草稿';
  await tap('switchKeys');
  assert(!s.field.mounted);
  assert.equal(await draft(),'草稿');
  assert(await el('pad').isVisible());
  await key('a');await key('⇧');await key('B');await key('123');await key('7');
  await key('退格');await key('9');await key('空白');await key('換行');
  assert.equal(await draft(),'草稿aB9 \n');
  assert.equal(s.pasteReads,0);
  s.clipText='中文🎸';await key('貼上');await key('退格');
  assert.equal(s.pasteReads,1);assert.equal(await draft(),'草稿aB9 \n中文');
  await tap('switchKeys');assert(s.field.mounted);assert.equal(s.field.value,'草稿aB9 \n中文');
  assert(!await el('pad').isVisible());
  s.screen=[0,0,852,393];s.tick(65);
  await page.setViewportSize({width:852,height:393});
  await page.waitForFunction(()=>innerWidth===852);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await flush();await checkFrame();
  assert.equal(s.field.value,'草稿aB9 \n中文');
  await tap('switchKeys');
  const a=await el('pad').boundingBox(),b=await el('draft').boundingBox();
  assert(a.y>=b.y+b.height&&a.y+a.height<=393);
  await tap('applyText');assert(await el('textBox').isVisible());
  await tap('editText');assert.equal(s.field.value,'草稿aB9 \n中文');
  const attempts=s.focusAttempts;
  s.lockComplete();s.tick(900);
  assert(!s.field.mounted&&!s.field.focused&&!s.visible);
  assert.equal(s.focusAttempts,attempts);
  assert.equal(s.photos.length+s.writes.length+s.reads,0);
  assert(!s.log.some(line=>/愛音|爽世|取消的文字|草稿|中文/.test(line)));
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('PASS',bridge?'messages':'poll',mode,'native text, composition, cancel, limit, local keys, explicit paste, rotation, lock cleanup');
}

(async()=>{
  const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
  try{
    await run(browser,true,'late');
    await run(browser,false,'denied');
    await run(browser,true,'unavailable');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
