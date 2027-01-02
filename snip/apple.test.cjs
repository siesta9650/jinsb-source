// Apple's translation through jinsb-Duo: files and notifications are simulated.
const assert=require('node:assert/strict');
const simulate=require('./test.cjs');
const lines=['光が届く。','Same','Same','あの夜は','42'];
const boxes=[[.05,.83,.42,.045],[.54,.89,.41,.045],[.54,.83,.41,.045],[.05,.89,.42,.045],[.05,.77,.42,.045]];
function begin(opts={},lang='zh-CN',answer){
  const files=new Map(),posts={},asked=[];let removed=0;
  const setup=(s,classes,objc)=>{
    const json=v=>({length:()=>v.length,text:v,writeToFile_atomically_:path=>{if(opts.readOnly)return false;files.set(path,v);return true}});
    classes.NSString={alloc:()=>({initWithData_encoding_:(d,n)=>{assert.equal(n,4);return d.text}})};
    bytes=json;
    classes.NSFileManager={defaultManager:()=>objc({createDirectoryAtPath_withIntermediateDirectories_attributes_error_:()=>true,
      isWritableFileAtPath_:()=>true,removeItemAtPath_error_:p=>{removed++;return files.delete(p)}})};
    classes.NSData.dataWithContentsOfFile_=p=>files.has(p)?json(files.get(p)):null;
  };
  const folder='/var/mobile/Library/SpringBoard/Translate-Duo/';
  const engine={onPost:(name,fn)=>{posts[name]=fn;if(name.endsWith('lockcomplete'))lock=fn},post:name=>{
    assert.equal(name,'com.beinglida.translate.ask');const ask=JSON.parse(files.get(folder+'request.json'));files.delete(folder+'request.json');asked.push(ask);
    if(answer===undefined)return;
    posts['com.beinglida.translate.taken']();reply(answer(ask));
  }};
  let lock,bytes;
  if(!opts.noTools)engine.__jinsb={tools:{keep:v=>({p:v}),mo:(p,sel,n)=>{assert.equal(sel,'dataUsingEncoding:');assert.equal(n,4n);return {p}},nativeAt:p=>p,wrap:p=>bytes(p)}};
  const reply=a=>{if(!a)return;files.set(folder+'answer.json',JSON.stringify(a));posts['com.beinglida.translate.done']()};
  const s=simulate({translateEngine:'Apple',lines,boxes,renderer:'ok',material:'glass',setup,engine,...opts});
  s.begin();s.action('translate:0,0,1179,2556');s.action('google:1:ready');
  if(opts.translateEngine)assert.match(s.html,/connect-src https:\/\/translate\.googleapis\.com/);
  else assert.match(s.html,/connect-src 'none';/,'the page cannot reach the network');
  s.action('google:1:start:'+lang);return Object.assign(s,{asked,reply,files,lock:()=>lock()});
}
const result=s=>{const call=s.returns.filter(v=>v.startsWith('window.finishDeepL(')).at(-1);return call&&JSON.parse(call.slice(call.indexOf('(')+1,-1))};
{ // Whole paragraphs go out, and come back to their own lines.
  const s=begin({},'zh-CN',ask=>({id:ask.id,out:['那一夜，光会到达。','相同 一样'],missing:[]}));
  assert.deepEqual(s.asked.map(a=>[a.target,a.texts]),[['zh-Hans',['あの夜は光が届く。','Same Same']]]);
  const {values,error}=result(s);assert.equal(error,null);assert.equal(values[3]+values[0],'那一夜，光会到达。');assert.deepEqual([values[1],values[2],values[4]],['相同','一样',null]);
  assert.equal(s.files.size,0);assert(!s.log.join('').includes('光'));
}
for(const [lang,code] of [['zh-TW','zh-Hant'],['en','en'],['ja','ja']])assert.equal(begin({},lang).asked[0].target,code);
{ // One part without an answer keeps its words; a language that is not downloaded is named.
  const s=begin({},'zh-CN',ask=>({id:ask.id,out:[null,'相同 一样'],missing:['ja']}));assert.deepEqual(result(s).values.slice(0,4),[lines[0],'相同','一样',lines[3]]);
  const t=begin({language:'简体中文'},'zh-CN',ask=>({id:ask.id,out:[null,null],missing:['ja']}));assert.match(result(t).error,/“翻译”App 中下载语言：日本語 \+ 简体中文/);
  assert.match(result(begin({},'ms',ask=>({id:ask.id,out:[null,null],missing:[]}))).error,/Apple 無法/);
}
{ // The app is not there, the folder is closed, the answer is an old one or comes too late.
  const s=begin();assert(!result(s));s.tick(3000);assert.match(result(s).error,/jinsb-Duo/);
  s.reply({id:s.asked[0].id,out:['a b','c d'],missing:[]});assert.equal(result(s).values,null);
  s.action('google:1:ready');s.action('google:1:start:en');assert.equal(s.asked.length,2);assert.notEqual(s.asked[0].id,s.asked[1].id);
  assert.match(result(begin({readOnly:true})).error,/無法傳送/);assert.match(result(begin({noTools:true})).error,/Stay without jinsb/);
  const old=begin({},'en',ask=>({id:ask.id-1,out:['a b','c d'],missing:[]}));assert(!result(old));old.tick(25000);assert.match(result(old).error,/逾時/);
}
const google=s=>{const call=s.returns.filter(v=>v.startsWith('window.runGoogle(')).at(-1);return call&&JSON.parse(call.slice(call.indexOf('(')+1,-1))};
{ // Apple, then Google: nothing goes out when Apple does it all, else only the rest.
  const both={translateEngine:'Apple, then Google'};
  const all=begin(both,'zh-CN',ask=>({id:ask.id,out:['那一夜，光会到达。','相同 一样'],missing:[]}));assert(!google(all));assert.equal(result(all).error,null);
  const some=google(begin(both,'zh-CN',ask=>({id:ask.id,out:[null,'相同 一样'],missing:['ja']})));assert.deepEqual(some.groups,[[[3,0]]]);assert.deepEqual([some.known[1],some.known[2],some.key],['相同','一样','']);
  const none=begin(both);assert(!google(none));none.tick(3000);assert.deepEqual(google(none).groups,[[[3,0],[1,2]]]);assert.deepEqual(google(none).known,[]);
  assert(google(begin({...both,noTools:true})));assert(google(begin({...both,readOnly:true})));
  const only=begin({});only.tick(3000);assert(!google(only),'Apple alone never falls back');
}
for(const event of ['lock','disable','close']){
  const s=begin({},'en',()=>null);
  if(event==='lock')s.lock();if(event==='disable')s.enable(false);if(event==='close')s.action('google:1:close');
  s.reply({id:s.asked[0].id,out:['a b','c d'],missing:[]});assert(!result(s),event);
}
{ // Sharing keeps words whole, gives every line something, and loses nothing.
  const many=['The first line of it','goes on here','end'],at=many.map((_,i)=>[.1,.9-i*.03,[.7,.5,.1][i],.025]);
  for(const text of ['A rather long translation that has to be shared among three lines','这是一段需要分到三行里的译文，标点不能放在行首。','ab c','สวัสดีชาวโลกวันนี้อากาศดีมาก']){
    const s=begin({lines:many,boxes:at},'en',ask=>{assert.equal(ask.texts.length,1);return {id:ask.id,out:[text],missing:[]}}),v=result(s).values;
    assert.equal(v.join('').replace(/\s/g,''),text.replace(/\s/g,''));assert(v.every(Boolean));assert(v.every(t=>!/^[，。]/.test(t)),String(v));
    if(text[0]==='A')assert.equal(v.join(' '),text);
  }
}
for(const [locale,code] of [['zh-Hans-US','zh-CN'],['zh-Hant-HK','zh-TW'],['en-US','en'],['ja-JP','ja'],['sv-SE','en']]){
  const s=simulate({translateEngine:'Apple',translateTarget:'Language of the iPhone',locale,lines,boxes,renderer:'ok',material:'glass'});
  s.begin();s.action('translate:0,0,1179,2556');const call=s.returns.find(v=>v.startsWith('window.offerGoogle('));
  const offer=JSON.parse(call.slice(call.indexOf('(')+1,-1));assert.equal(offer.target,code);assert(offer.apple&&!offer.deepl);
}
// The real page, from the tap on Translate to the painted result.
(async()=>{
  let browser2;
  const {chromium}=require('playwright');
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
  try{for(const ask of [true,false])for(const [width,height] of [[466,678],[669,951],[951,669]]){
    const s=simulate({translateEngine:'Apple',language:'简体中文',askTranslateTarget:ask,translateTarget:'简体中文',lines,boxes,renderer:'ok',material:'glass'});
    s.screen=[0,0,width,height];s.begin();
    const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:'reduce'}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));await page.setContent(s.html);await page.evaluate(()=>{window.tool('full');window.tool('translate')});
    const offer=JSON.stringify({id:1,rows:lines.map((text,i)=>({text,box:boxes[i]})),rect:[0,0,1179,2556],swatch:null,
      targets:{'简体中文':'zh-CN',English:'en'},target:'zh-CN',cloud:false,deepl:false,apple:true,ask,groups:[[[3,0],[1,2]]]});
    await page.evaluate('window.offerGoogle('+offer+')');
    if(ask){
      assert.equal(await page.locator('#googleTitle').textContent(),'Apple 翻译');assert.match(await page.locator('#googleStatus').textContent(),/本机/);
      await page.locator('#googleApply').tap();
    }
    assert.match(await page.title(),/:google:1:start:zh-CN$/);
    await page.evaluate(()=>window.finishDeepL({id:1,values:null,error:'x'}));assert(await page.locator('#googleApply').isEnabled());await page.locator('#googleApply').tap();
    await page.evaluate(()=>window.finishDeepL({id:1,values:['光会到达','相同','一样','那一夜',null],error:null}));
    assert(await page.locator('#googlePanel').isHidden());assert.match(await page.title(),/:google:1:close$/);assert.deepEqual(errors,[]);await page.close();
  }}finally{await browser.close()}
  { // The rest goes to Google from the page, and only the rest.
    const s=simulate({translateEngine:'Apple, then Google',lines,boxes,renderer:'ok',material:'glass'});s.begin();const page=await (browser2=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined})).newPage();
    let sent=null;await page.route('https://translate.googleapis.com/**',r=>{sent=new URLSearchParams(r.request().postData()).get('q');r.fulfill({json:[sent.split('\n').map((t,i,a)=>['译'+t+(i<a.length-1?'\n':''),t+(i<a.length-1?'\n':'')])],headers:{'access-control-allow-origin':'*'}})});
    await page.setContent(s.html);await page.evaluate(()=>{window.tool('full');window.tool('translate')});
    await page.evaluate('window.offerGoogle('+JSON.stringify({id:1,rows:lines.map((text,i)=>({text,box:boxes[i]})),rect:[0,0,1179,2556],swatch:null,targets:{'简体中文':'zh-CN'},target:'zh-CN',cloud:false,deepl:false,apple:true,both:true,ask:false,groups:[[[3,0],[1,2]]]})+')');
    await page.evaluate(()=>window.runGoogle({id:1,key:''}));assert.equal(sent,null);
    await page.evaluate(()=>window.runGoogle({id:1,key:'',groups:[[[3,0]]],known:[null,'相同','一样',null,null]}));
    assert.equal(sent,lines[3]+'\n'+lines[0]);assert(await page.locator('#googlePanel').isHidden());await browser2.close();
  }
  console.log('PASS Apple page');
})().catch(e=>{console.error(e);process.exitCode=1});
console.log('PASS Apple translation: paragraphs, lines, missing languages, missing app, cancel');
