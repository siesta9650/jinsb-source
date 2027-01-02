// Exercise the packaged editor, native message flow, fetch bodies and PNGs.
// All network requests are intercepted before leaving the browser.
const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const {PNG}=require('pngjs');
const simulate=require('./test.cjs');
const {start}=require('./scroll-host.test.cjs');
const key='only-for-cloud-test';
const lines=['Good morning','Second line','Good morning','12345'];
const boxes=[[.08,.81,.60,.09],[.19,.41,.68,.08],[.01,.01,.42,.08],[.15,.55,.4,.04]];
function preview({size:[width,height]}){
  const p=new PNG({width,height});
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)p.data.set(y<height/2?[19,24,33,255]:[246,248,252,255],4*(y*width+x));
  return PNG.sync.write(p).toString('base64');
}
function decodeInk(encoded){
  const {width,height,data}=PNG.sync.read(Buffer.from(encoded,'base64'));
  return {width,height,ink:data};
}
function nothingWritten(s){
  assert.equal(s.strings.length+s.writes.length+s.shares.length+s.photos.length+s.sounds.length+s.reads,0);
  assert(!s.log.join('').includes(key)&&!s.log.join('').includes(lines[0]));
}
for(const event of ['lock','disable','timeout','switch','missing','empty','wrongID']){
  const s=simulate({translateEngine:'Google Cloud',googleCloudKey:event==='missing'?'':key,boxes:event==='empty'?[]:boxes});
  s.begin();s.action('translate:15,25,250,110');
  assert(!s.html.includes(key)&&!s.returns.join('').includes(key));
  if(event==='lock'){s.locked=true;s.tick(60)}
  if(event==='disable')s.enable(false);
  if(event==='timeout')s.tick(6100);
  if(event==='switch'){s.translateEngine='Google Translate';s.action('google:1:start')}
  if(event==='wrongID'){s.action('google:2:start');s.action('google:1:close')}
  if(event==='empty'){assert.match(s.returns.at(-1),/offerGoogle.*"rows":\[\]/);s.action('google:1:close')}
  if(event==='lock'||event==='disable')assert(!s.visible);
  else assert.match(s.returns.at(-1),/resumeEditor/);
  assert(!s.returns.join('').includes(key));nothingWritten(s);
}
async function scenario(browser,mode){
  const cloud=mode==='cloud',long=mode==='long';
  const opts={material:'glass',lines,boxes,translateEngine:cloud?'Google Cloud':'Google Translate',
    googleCloudKey:key,translateTarget:'English',language:cloud?'English':'繁體中文',preview,decodeInk};
  const extra=Array.from({length:99},(_,i)=>'Another paragraph '+i);
  if(long){
    opts.lines=lines.concat(extra);
    // Keep the 99 independent labels separated by gutters for the batch test.
    opts.boxes=boxes.concat(extra.map((_,i)=>[.04+.16*(i%6),.38-Math.floor(i/6)*.017,.13,.005]));
  }
  const s=long?start(opts):simulate({...opts,renderer:'ok'});
  if(long){s.first();s.add(778);s.add(902);s.command('done',350)}else s.begin();
  assert(!s.html.includes(key));
  const page=await browser.newPage({viewport:cloud?{width:320,height:568}:{width:393,height:852},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  const errors=[],calls=[];
  let response='ok';
  page.on('pageerror',e=>errors.push(String(e)));
  page.setDefaultTimeout(4500);
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.protocol==='data:')return route.continue();
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'content-type,x-goog-api-key',
      'access-control-allow-methods':'POST,OPTIONS','content-type':'application/json'};
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
    const body=req.postData();
    calls.push({url,method:req.method(),body,key:req.headers()['x-goog-api-key']});
    if(response==='limited')return route.fulfill({status:429,headers,body:'{}'});
    const input=cloud?JSON.parse(body).q:new URLSearchParams(body).get('q').split('\n');
    const pairs=input.map((t,i)=>[(['早安','第二行較長的文字'][i]||'譯文')+(i+1<input.length?'\n':''),t]);
    if(response==='mismatch'||response==='broken tail'&&calls.length===2)pairs.pop();
    const value=cloud?{data:{translations:pairs.map(([translatedText])=>({translatedText}))}}:[pairs,null,'en'];
    await route.fulfill({headers,body:JSON.stringify(value)});
  });
  await page.setContent(s.html);
  await page.evaluate(()=>{window.webkit={messageHandlers:{snipInk:{postMessage:v=>window.packet=v}}}});
  const tool=id=>page.evaluate(id=>window.tool(id),id);
  const tap=id=>page.locator('#'+id).tap();
  let cursor=s.returns.length;
  async function pump(){
    s.title=await page.title();s.tick(350);
    while(cursor<s.returns.length)await page.evaluate(s.returns[cursor++]);
  }
  if(mode==='region'){
    await page.mouse.move(40,180);await page.mouse.down();await page.mouse.move(340,550);await page.mouse.up();
  }else if(!long)await tool('full');
  const rect=mode==='region'?[120,540,900,1110]:[0,0,1179,long?4236:2556];
  await pump();await tool('translate');await pump();await pump();
  assert.equal(calls.length,0);assert(s.panels.slice(-2).every(p=>p.hidden));
  assert.equal(await page.locator('#googleOriginal').textContent(),opts.lines.join('\n'));
  assert.equal(await page.locator('#googleSource').inputValue(),'auto');
  assert.equal(await page.locator('#googleSource option').count(),17);
  assert.equal(await page.locator('#googleTarget').inputValue(),'en');
  assert.equal(await page.locator('#googleTarget option').count(),16);
  await page.selectOption('#googleTarget','zh-TW');
  assert(!s.returns.join('').includes(key));
  if(mode==='region'){
    for(response of ['limited','mismatch']){
      await tap('googleApply');await pump();await pump();
      assert(await page.locator('#googleStatus.error').isVisible());
      assert(await page.locator('#ink').isHidden());
      assert(await page.locator('#googleApply').isEnabled());nothingWritten(s);
    }
    response='ok';
  }
  if(long){
    response='broken tail';
    await tap('googleApply');await pump();await pump();
    assert.equal(calls.length,2);assert(await page.locator('#googleStatus.error').isVisible());
    assert(await page.locator('#ink').isHidden(),'failed last batch must not commit earlier results');
    calls.length=0;response='ok';
  }
  await tap('googleApply');await pump();
  assert.match(await page.title(),/:google:\d+:close$/,await page.locator('#googleStatus').textContent());
  await pump();await pump();
  assert.equal(calls.length,mode==='region'?3:long?2:1);
  const sent=[];
  for(const call of calls){
    assert.equal(call.method,'POST');
    assert.equal(call.url.origin+call.url.pathname,cloud?'https://translation.googleapis.com/language/translate/v2':'https://translate.googleapis.com/translate_a/single');
    assert(!call.url.href.includes(key)&&!call.url.searchParams.has('q'));
    assert.equal(call.key,cloud?key:undefined);
    if(cloud)assert.deepEqual(JSON.parse(call.body),{q:lines.slice(0,2),format:'text',target:'zh-TW'});
    else {
      assert.equal(call.url.searchParams.get('sl'),'auto');
      assert.equal(call.url.searchParams.get('tl'),'zh-TW');
      const params=new URLSearchParams(call.body);
      assert.deepEqual([...params.keys()],['q']);
      sent.push(...params.get('q').split('\n'));
    }
  }
  if(!cloud)assert.deepEqual(sent,long?lines.slice(0,2).concat(extra):Array(3).fill(lines.slice(0,2)).flat());
  assert(await page.locator('#googlePanel').isHidden());
  assert(s.panels.slice(-2).every(p=>!p.hidden));nothingWritten(s);
  const encoded=await page.locator('#ink').evaluate(c=>c.toDataURL().split(',')[1]);
  const img=decodeInk(encoded);
  assert.deepEqual([img.width,img.height],rect.slice(2));
  function pixel(x,y){
    const off=4*(Math.floor(y*img.height)*img.width+Math.floor(x*img.width));
    return Array.from(img.ink.subarray(off,off+4));
  }
  assert.deepEqual(pixel(.078,.17),[19,24,33,255]);
  assert.deepEqual(pixel(.188,.55),[246,248,252,255]);
  assert.equal(pixel(.39,.95)[3],255);
  assert.equal(pixel(.99,.7)[3],0);assert.equal(pixel(.25,.43)[3],0);
  assert(img.ink.some((c,i)=>i%4===0&&i<img.ink.length*.25&&c>200),'light letters on dark background');
  assert(!s.returns.filter(t=>!t.startsWith('window.runGoogle(')).join('').includes(key));
  await tool('copy');
  const packet=await page.evaluate(()=>window.packet);
  assert.equal(packet.split(':').slice(1,3).join(':'),'copy:'+rect.join());
  assert(decodeInk(packet.split(':')[3]).ink.equals(img.ink));
  s.post(packet);s.tick(550);
  assert(s.writes[0].data.ink.equals(img.ink));
  await page.evaluate(()=>window.resumeEditor(''));
  await tool('translate');assert.match(await page.title(),/:translate:/);
  const offer=s.returns.find(v=>v.startsWith('window.offerGoogle('));
  await page.evaluate(offer);
  assert.equal(await page.locator('#googleTarget').inputValue(),'zh-TW');
  if(mode==='region'){
    // Cancel a re-translation while the service is pending. The old overlay stays intact.
    await page.evaluate(()=>{
      const original=window.fetch;
      window.fetch=(_,opts)=>new Promise((resolve,reject)=>{
        opts.signal.addEventListener('abort',()=>{window.aborted=true;reject(Error('aborted'))});
      });
      document.querySelector('#googleApply').click();
      window.runGoogle({id:1,key:''});
      window.fetch=original;
    });
    await tap('googleClose');
    assert(await page.evaluate(()=>window.aborted));
    assert.equal(await page.locator('#ink').evaluate(c=>c.toDataURL().split(',')[1]),encoded);
    await page.evaluate(offer);
  }
  assert(await page.locator('#googlePanel section').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await tap('googleUndo');
  assert(await page.locator('#ink').isHidden());
  assert.deepEqual(errors,[]);await page.close();
  console.log('PASS Google',mode,'opt-in, language, request isolation, coordinates, contrast, flatten and remove');
}
(async()=>{
  const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
  try{for(const scenarioName of ['region','cloud','long'])await scenario(browser,scenarioName)}
  finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
