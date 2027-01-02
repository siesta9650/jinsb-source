// Use packaged HTML in both browser engines and simulate the matching native controls.
const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const simulate=require('./test.cjs');
const useWebKit=process.argv.includes('--webkit');
const english=require('./en.json'),simplified=require('./zh-Hans.json');
assert.deepEqual(Object.keys(simplified).sort(),Object.keys(english).sort());
for(const [language,locale] of [['简体中文','en-US'],[undefined,'zh-CN'],['自動 / Auto','zh-Hans-SG']]){
  const s=simulate({material:'glass',locale,language,lines:['測試內容不轉換']});
  s.begin();assert.match(s.html,/lang="zh-Hans"/);
  assert.deepEqual(s.buttons.slice(0,3).map(b=>b.label),['区域','全屏','长截图']);
  s.action('ocr:10,10,280,400');
  assert.equal(s.langs[0],'zh-Hans');assert.equal(s.toast,'已复制识别文字');
  assert.equal(s.strings[0],'測試內容不轉換');
}


for(const [language,locale,en] of [['English','zh-TW',true],['繁體中文','en-GB',false],
  ['自動 / Auto','en-US',true],[undefined,'zh-Hant-TW',false],['自動 / Auto','de-DE',true]]){
  const s=simulate({material:'glass',locale,language,textInput:'ok'});
  s.begin();
  assert(s.html.includes('lang="'+(en?'en':'zh-Hant')+'"'));
  assert.equal(s.buttons[0].label,en?'Region':'區域');
  assert.equal(s.buttons[2].label,en?'Scroll':'長截圖');
  assert.equal(s.buttons[6].label,en?'Pin':'釘選');
  assert.equal(s.buttons[8].label,en?'Translate':'翻譯');
  assert.equal(s.buttons[11].label,en?'Save + Copy':'儲存並複製');
  s.post('input:'+JSON.stringify({op:'open',id:55,value:'編輯',frame:[24,120,320,60]}));
  assert.equal(s.field.value,'編輯');
  assert.deepEqual(s.buttons.slice(-2).map(b=>b.title),en?['Cancel','OK']:['取消','確定']);
  s.buttons.at(-2).tap();
  s.action('ocr:10,10,280,400');
  assert.equal(s.langs[0],en?'en-US':'zh-Hant');
  assert.equal(s.strings[0],'第一行\nLine two');
  assert.equal(s.toast,en?'Text copied':'已複製辨識文字');
}
{
  const s=simulate({language:'English',photoResult:'error'});s.begin();
  s.action('both:21,30,220,330');assert.match(s.returns.at(-1),/Copied\. Save failed/);
  s.action('cancel');s.language='繁體中文';s.change();s.begin();assert.match(s.html,/lang="zh-Hant"/);
  const denied=simulate({language:'English',allowed:false});denied.begin();
  assert.equal(denied.toast,'Screenshots are unavailable.');
}
const locales=['ja-JP','ko_KR','es-419'];
for(const locale of locales){
  const lang=locale.slice(0,2),labels=require('./'+lang+'.json');
  const s=simulate({language:'自動 / Auto',locale,material:'glass'});
  s.begin();
  assert(s.html.includes('lang="'+lang+'"'));
  assert.deepEqual(s.buttons.slice(0,3).map(b=>b.label),['區域','全螢幕','長截圖'].map(k=>labels[k]));
  assert.equal(s.buttons[6].label,labels['釘選']);
  assert.equal(s.buttons[8].label,labels['翻譯']);
  s.action('ocr:10,10,280,400');
  assert.equal(s.langs[0],'en-US');
  assert.equal(s.toast,labels['已複製辨識文字']);
}
async function run(browser,width,height,locale='en-US'){
  const lang=locale.slice(0,2),labels=require('./'+lang+'.json');
  const s=simulate({language:'自動 / Auto',locale});s.screen=[0,0,width,height];s.begin();
  const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(2400);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.setContent(s.html);
  const tap=id=>page.locator('#'+id).tap();
  const check=async()=>{
    const issues=await page.evaluate(()=>{
      const checkHan=document.documentElement.lang!=='ja';
      const bad=[];
      for(const el of document.querySelectorAll('button,nav,strong,textarea,[aria-label],#hint,output,#textWarning')){
        for(const key of ['aria-label','title','placeholder']){
          if(checkHan&&/\p{Script=Han}/u.test(el.getAttribute(key)||''))bad.push([el.id,key]);
        }
        if(!el.offsetWidth)continue;
        if(checkHan&&/\p{Script=Han}/u.test(el.textContent))bad.push([el.id,el.textContent]);
        const rect=el.getBoundingClientRect();
        if(rect.left<-.6||rect.right>innerWidth+.6||rect.top<-.6||rect.bottom>innerHeight+.6||
           el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1)
          bad.push([el.id,rect.x,rect.y,el.scrollWidth,el.clientWidth,el.scrollHeight,el.clientHeight]);
      }
      return bad;
    });
    assert.deepEqual(issues,[],JSON.stringify({lang,width,height,issues}));
  };
  await tap('full');await check();
  assert.equal(await page.locator('#both').textContent(),labels['儲存並複製']);
  assert.equal(await page.locator('#ocr + #translate').textContent(),labels['翻譯']);
  await tap('region');
  const r=await page.locator('#stage').boundingBox();
  await page.mouse.move(r.x+r.width*.2,r.y+r.height*.46);
  await page.mouse.down();await page.mouse.move(r.x+r.width*.82,r.y+r.height*.7);await page.mouse.up();
  assert(await page.locator('#reset').isVisible());
  await check();
  await tap('translate');
  assert.equal(await page.locator('output').textContent(),labels['正在準備翻譯…']);
  await page.evaluate(()=>window.resumeEditor(''));
  await tap('pen');await check();
  assert.equal(await page.locator('#colors button').first().getAttribute('aria-label'),labels['紅色']);
  await tap('shape');await check();
  await tap('mosaic');await check();await page.evaluate(()=>window.loadMosaic(''));await check();
  await tap('text');await check();
  const p=await page.locator('#box').boundingBox();
  await page.touchscreen.tap(p.x+8,p.y+8);await check();
  await page.locator('#draft').fill('測試');await tap('applyText');await check();
  await tap('editText');assert.equal(await page.locator('#draft').inputValue(),'測試');
  await tap('discardText');await tap('deleteText');await tap('done');
  await tap('both');await check();
  assert.equal(await page.locator('output').textContent(),labels['正在儲存並複製…']);
  await page.evaluate(()=>window.resumeEditor('找不到文字，請重新框選'));
  assert.equal(await page.locator('output').textContent(),labels['找不到文字，請重新框選']);await check();
  assert.deepEqual(errors,[]);await page.close();
  console.log('PASS UI, accessible names, controls, layout and user text',lang,width,height);
}
(async()=>{
  const browser=useWebKit?await webkit.launch():await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
  try{
    await Promise.all(['en-US',...locales].map(async locale=>{
      const screens=locale==='en-US'?[[393,852],[852,393],[320,568],[568,320]]:[[320,568],[568,320]];
      for(const [w,h] of screens)await run(browser,w,h,locale);
    }));
  }
  finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
