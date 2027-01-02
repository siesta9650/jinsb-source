// Feed the real editor and message bridge synthetic Vision observations.
// Intercept requests locally. The service can reflow a paragraph freely.
const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const simulate=require('./test.cjs');
const {start}=require('./scroll-host.test.cjs');
const original=['（雨上がりの空）','いつもの帰り道','（夕暮れの駅）','あの日拾った小さな鍵を','妹といっしょに届けた。'];
const translated=['（雨後的天空）','熟悉的回家路','（黃昏的車站）','那天，我和妹妹一起把撿到的小鑰匙送回去了。'];
const boxes=original.map((_,i)=>[.12,.84-i*.068,[.39,.34,.35,.51,.55][i],.046]);
const key='local-test-key';
async function scenario(browser,mode){
  const cloud=mode==='cloud',long=mode==='long';
  const opts={material:'glass',renderer:'ok',lines:[],boxes,language:cloud?'English':'繁體中文',
    translateEngine:cloud?'Google Cloud':'Google Translate',googleCloudKey:key};
  const s=long?start(opts):simulate(opts);
  if(long){s.first();s.add(810);s.command('done',350)}else s.begin();
  const page=await browser.newPage({viewport:cloud?{width:320,height:568}:{width:393,height:852},
    isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(4500);
  const errors=[],requests=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
    const req=route.request();
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'content-type,x-goog-api-key',
      'access-control-allow-methods':'POST,OPTIONS','content-type':'application/json'};
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
    requests.push({url:req.url(),body:req.postData(),key:req.headers()['x-goog-api-key']});
    const paragraphs=translated.join(long?'':'\n');
    const value=cloud?{data:{translations:[{translatedText:paragraphs}]}}:
      [long?[[paragraphs,original.join('')]]:translated.map((t,i)=>[t+(i===3?'':'\n'),i===3?original.slice(i).join(''):original[i]]),null,'ja'];
    await route.fulfill({headers,body:JSON.stringify(value)});
  });
  await page.setContent(s.html);
  let cursor=s.returns.length;
  async function pump(){
    s.title=await page.title();s.tick(400);
    while(cursor<s.returns.length)await page.evaluate(s.returns[cursor++]);
  }
  await page.evaluate(()=>{
    const apply=markup.applyTranslation;
    markup.applyTranslation=items=>{window.strips=items;apply(items)};
    if(!isLong)window.tool('full');
  });
  await pump();
  await page.evaluate(()=>window.tool('translate'));
  await pump();await pump();
  assert(await page.locator('#googleApply').isDisabled());
  assert(await page.locator('#googleSource').isEnabled());
  assert.equal(s.ocr.length,1);
  const frozen=s.ocr[0];
  s.lines=original;
  await page.selectOption('#googleSource','ja');
  assert(await page.locator('#googleApply').isDisabled());
  await pump();await pump();
  assert.deepEqual(s.langs,['ja-JP']);assert(!s.auto);
  assert.equal(s.ocr.length,2);assert.equal(s.ocr[1],frozen);
  assert.equal(await page.locator('#googleOriginal').textContent(),original.join('\n'));
  assert.equal(await page.locator('#googleCount').textContent(),cloud?'5 lines · 1 paragraph':'5 行 · 1 段');
  assert(await page.locator('#googleApply').isEnabled());
  assert.equal(requests.length,0);
  assert.equal(s.writes.length+s.strings.length+s.photos.length+s.reads,0);
  for(const [width,height] of [[320,568],[393,852],[568,320],[852,393]]){
    await page.setViewportSize({width,height});
    assert(await page.locator('#googlePanel section').evaluate(el=>
      el.scrollWidth<=el.clientWidth+1 && el.scrollHeight<=el.clientHeight+1 &&
      Array.from(el.querySelectorAll('label,select,button:not([hidden])')).every(field=>
        field.offsetHeight>=44 && field.getBoundingClientRect().right<=innerWidth)),mode+' '+width);
  }
  await page.setViewportSize({width:393,height:852});
  await page.locator('#googleApply').tap();await pump();
  await page.waitForFunction(()=>window.strips?.length===5);
  assert.equal(requests.length,1);
  const [{url,body,key:header}]=requests;
  if(cloud){
    assert.deepEqual(JSON.parse(body),{q:[original.join('')],target:'zh-TW',format:'text',source:'ja'});
    assert.equal(header,key);
  }else{
    assert.equal(new URL(url).searchParams.get('sl'),'ja');
    assert.equal(new URLSearchParams(body).get('q'),original.join(''));
    assert(!header);
  }
  assert(!s.log.join('').includes(key)&&!s.log.join('').includes(original[0]));
  assert.equal(await page.locator('#googleOriginal').textContent(),'');
  const painted=await page.evaluate(()=>{
    const ctx=document.querySelector('#ink').getContext('2d');
    const alpha=(x,y)=>ctx.getImageData(x,y,1,1).data[3];
    return {strips:window.strips,covered:window.strips.map(r=>alpha(r.x+1,r.y+1)),
      gap:alpha(window.strips[0].x,window.strips[0].y+window.strips[0].h+1)};
  });
  assert.deepEqual(painted.covered,[255,255,255,255,255]);assert.equal(painted.gap,0);
  assert.equal(painted.strips.flatMap(r=>r.lines).join('').replace(/\s/g,''),translated.join(''));
  assert.equal(new Set(painted.strips.map(r=>r.size)).size,1);
  assert(painted.strips.every(r=>r.size>0&&r.lines.length<=2));
  assert.equal(s.captures,long?3:1);assert.deepEqual(errors,[]);
  await page.close();
  console.log('PASS',mode,'manual OCR refresh from frozen pixels, 5 lines into one paragraph, 4 or 1 returned, intact overlay and gutters');
}
async function layout(browser){
  const s=simulate();s.begin();
  const page=await browser.newPage();await page.setContent(s.html);
  const result=await page.evaluate(()=>{
    const box=(text,x,y,w=180,h=20)=>({text,x,y,w,h,extra:0});
    const column=[box('morning',0,27),box('moon',240,27),box('Good',0,0),box('Blue',240,0),
      box('Large title',0,51,200,40),box('First',0,170),box('Second',0,250),box('• List',0,276)];
    const groups=translationBlocks(column).map(b=>b.text);
    const ctx=document.createElement('canvas').getContext('2d');
    const repeated=translationBlocks([box('はい',0,0),box('はい',0,26)])[0].text;
    const samples=['Short','A paragraph spans several lines without losing a single word.',
      '一行目\n二行目\n三行目\n四行目\n五行目','مرحبا بك في الألبوم','程序員👩‍💻辦公室🗂️','a'.repeat(300)];
    const layouts=samples.map(value=>layoutTranslation(ctx,[box('',0,0),box('',0,27)],value));
    return {groups,repeated,samples,layouts};
  });
  assert.deepEqual(result.groups,['Good morning','Blue moon','Large title','First','Second','• List']);
  assert.equal(result.repeated,'はいはい');
  for(const [i,rows] of result.layouts.entries()){
    const letters=s=>s.replace(/\s+/g,'');
    assert.equal(letters(rows.flatMap(r=>r.lines).join('')),letters(result.samples[i]));
    assert(rows.every(r=>r.lines.length<=2&&r.size>=1));
  }
  assert(result.layouts[3].every(r=>r.rtl));
  assert(result.layouts[4].some(r=>r.lines.some(t=>t.includes('👩‍💻'))));
  await page.close();
  console.log('PASS separate columns, headings, bullets, repeats, line wrapping, RTL and emoji');
}
async function multipleBlocks(browser){
  const s=simulate({renderer:'ok',lines:['First part','continues','Second block'],
    boxes:[[.1,.8,.54,.05],[.1,.73,.58,.05],[.1,.33,.5,.05]]});
  s.begin();s.action('translate:0,0,1179,2556');
  const page=await browser.newPage();await page.setContent(s.html);
  await page.evaluate(()=>{
    window.tool('full');window.tool('translate');
    // The service adds a break inside the first paragraph but drops the
    // separator before the second. A simple split would misplace words.
    window.fetch=async(url,options)=>{
      window.body=options.body.get('q');
      return {ok:true,status:200,json:async()=>[[['第一行\n','First part '],
        ['接續文字','continues\n'],['另一段','Second block']]]};
    };
    const apply=markup.applyTranslation;
    markup.applyTranslation=items=>{window.strips=items;apply(items)};
  });
  await page.evaluate(s.returns.at(-1));
  await page.locator('#googleApply').click();
  await page.evaluate(()=>window.runGoogle({id:1,key:''}));
  assert.equal(await page.evaluate(()=>window.body),'First part continues\nSecond block');
  assert.deepEqual(await page.evaluate(()=>window.strips.map(r=>r.lines.join(''))),['第一行','接續文字','另一段']);
  await page.close();
  console.log('PASS source-aligned multiple paragraphs with extra and missing line breaks');
}
(async()=>{
  const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
  try{
    await layout(browser);await multipleBlocks(browser);
    for(const mode of ['free','cloud','long'])await scenario(browser,mode);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
