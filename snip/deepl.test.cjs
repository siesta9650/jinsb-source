// Packaged plugin, simulated Foundation delegate and real editor engines.
// Dummy keys never leave the test. No requests to live translation services.
const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const simulate=require('./test.cjs');
const {start}=require('./scroll-host.test.cjs');
const free='test-secret-key:fx',pro='test-pro-key';
const noop=()=>{};
function install(s,classes,objc){
  s.calls=[];
  const queue={};
  classes.NSOperationQueue={mainQueue:()=>queue};
  classes.NSURLSessionConfiguration={ephemeralSessionConfiguration:()=>({
    setHTTPShouldSetCookies_:noop,setURLCache_:noop,setTimeoutIntervalForRequest_:noop,setTimeoutIntervalForResource_:noop
  })};
  classes.NSURL={URLWithString_:url=>url};
  classes.NSJSONSerialization={
    dataWithJSONObject_options_error_:obj=>{
      const json=JSON.stringify(obj);
      return {length:()=>Buffer.byteLength(json),value:JSON.parse(json)};
    },
    JSONObjectWithData_options_error_:data=>JSON.parse(data.content)
  };
  classes.NSMutableData={data:()=>({content:'',length(){return this.content.length},appendData_(v){this.content+=v.bytes}})};
  classes.NSMutableURLRequest={requestWithURL_:url=>({url,headers:{},
    setHTTPMethod_(v){this.method=v},setValue_forHTTPHeaderField_(v,k){this.headers[k]=v},setHTTPBody_(v){this.body=v.value}})};
  classes.NSURLSession={sessionWithConfiguration_delegate_delegateQueue_(_,root,q){
    const client=objc({isEqual_:o=>o===client,invalidateAndCancel(){client.invalid=true},
      dataTaskWithRequest_(request){
        const callback=(method,value)=>s.methods['URLSession:'+method][1](root,noop,client,task,value);
        const task=objc({isEqual_:o=>o===task,response:()=>({statusCode:()=>task.status}),
          resume(){s.calls.push({request,task,client,main:q===queue,
            finish(texts=[],status=200,error=null,raw=null){
              task.status=status;
              const json=JSON.stringify(raw??{translations:texts.map(text=>({text}))});
              for(const bytes of [json.slice(0,10),json.slice(10)])
                callback('dataTask:didReceiveData:',{bytes,length:()=>bytes.length});
              callback('task:didCompleteWithError:',error);
            }
          })},cancel(){task.cancelled=true}});
        return task;
      }});
    return client;
  }};
}
if(require.main!==module){module.exports=install;return}
// Two interleaved columns, a numeric label and the same words in two contexts.
const lines=['光が届く。','Same','Same','あの夜は','42'];
const boxes=[[.05,.83,.42,.045],[.54,.89,.41,.045],[.54,.83,.41,.045],[.05,.89,.42,.045],[.05,.77,.42,.045]];
const defaults={translateEngine:'DeepL',deeplKey:free,lines,boxes,renderer:'ok',material:'glass'};
function begin(opts={},lang='zh-TW'){
  const s=simulate({...defaults,setup:install,...opts});
  s.begin();s.action('translate:0,0,1179,2556');s.action('google:1:ready');
  assert.equal(s.calls.length,0);
  assert.match(s.html,/connect-src 'none';/);
  s.action('google:1:start:'+lang);return s;
}
function result(s){
  const call=s.returns.at(-1);
  assert(call.startsWith('window.finishDeepL('),call.slice(0,120));
  return JSON.parse(call.slice(call.indexOf('(')+1,-1));
}
function privateOnly(s){
  const data=[s.title,s.html,...s.log,...s.returns].join('');
  assert(!data.includes(free)&&!data.includes(pro));
  assert(!s.log.join('').includes(lines[0]));
  assert.equal(s.reads+s.photos.length+s.writes.length+s.strings.length+s.shares.length,0);
}
const original=['あの夜は','光が届く。','Same','Same'];
const translated=['That night','Light arrives.','The first meaning','The other meaning'];
for(const [key,lang,code] of [[free,'zh-TW','ZH-HANT'],[pro,'zh-CN','ZH-HANS'],[free,'en','EN-US'],[free,'pt','PT-PT'],[pro,'ja','JA']]){
  const s=begin({deeplKey:key},lang);
  assert.equal(s.calls.length,1,s.returns.at(-1)?.slice(0,110));
  const {request,finish,main,client}=s.calls[0];
  assert(main);assert.equal(request.method,'POST');
  assert.equal(request.url,key===free?'https://api-free.deepl.com/v2/translate':'https://api.deepl.com/v2/translate');
  assert.deepEqual(request.headers,{'Content-Type':'application/json','Authorization':'DeepL-Auth-Key '+key});
  assert.deepEqual(request.body,{text:original,context:'あの夜は光が届く。\n\nSame Same',target_lang:code,preserve_formatting:true});
  finish(translated);
  assert.deepEqual(result(s),{id:1,values:[translated[1],translated[2],translated[3],translated[0],null],error:null});
  assert(client.invalid);privateOnly(s);
}
for(const [opts,lang] of [[{deeplKey:''},'ja'],[{deeplKey:'bad\nheader'},'ja'],[{classesAvailable:false},'ja'],[{},'xx']]){
  const s=begin(opts,lang);assert(!s.calls.length);assert.match(s.returns.at(-1),/resumeEditor/);privateOnly(s);
}
for(const [status,reason] of [[403,/金鑰/],[429,/限制/],[456,/額度/],[200,/行數/],[500,/連上/]]){
  const s=begin();s.calls[0].finish(['only one'],status);
  assert.match(result(s).error,reason);assert.equal(result(s).values,null);
  s.action('google:1:ready');s.action('google:1:start:ja');
  s.calls[0].finish(translated);
  assert.equal(result(s).values,null,'stale response must not affect retry');
  s.calls[1].finish(translated);assert.equal(result(s).error,null);privateOnly(s);
}
for(const event of ['lock','disable','close','timeout']){
  const s=begin(),call=s.calls[0];
  if(event==='lock')s.lockComplete();
  if(event==='disable')s.enable(false);
  if(event==='close')s.action('google:1:close');
  if(event==='timeout')s.tick(51000);
  assert(call.task.cancelled&&call.client.invalid,event);
  call.finish(translated);
  assert(!s.returns.some(v=>v.startsWith('window.finishDeepL(')));privateOnly(s);
}
for(const fail of [true,false]){
  const many=Array.from({length:54},(_,i)=>'Line '+i);
  const s=begin({lines:many,boxes:many.map((_,i)=>[.1,.96-i*.016,.7,.012])});
  const first=s.calls[0];
  assert.deepEqual(first.request.body.text,many.slice(0,50));
  assert(first.request.body.context.endsWith('Line 49 Line 50 Line 51'));
  first.finish(many.slice(0,50));
  assert(!s.returns.some(v=>v.startsWith('window.finishDeepL(')));
  const last=s.calls[1];assert.deepEqual(last.request.body.text,many.slice(50));
  assert(last.request.body.context.startsWith('Line 48 Line 49 Line 50'));
  last.finish(fail?[]:many.slice(50));
  assert.deepEqual(result(s).values,fail?null:many);privateOnly(s);
}
console.log('PASS DeepL native request contract, reading order, duplicate rows, limits, overlapping context, stale callbacks, retry and cancellation');

async function checkEditor(browser,mode,engine,ask){
  const deep=engine==='DeepL',cloud=engine==='Google Cloud',long=mode==='long';
  const options={...defaults,translateEngine:engine,googleCloudKey:'cloud-token',translateTarget:'日本語',
    askTranslateTarget:ask,language:'English'};
  const s=long?start(options,install):simulate({...options,setup:install});
  if(long){s.first();s.add(778);s.command('done',350)}else s.begin();
  const page=await browser.newPage({viewport:{width:393,height:852},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(4500);
  const errors=[],requests=[];
  page.on('pageerror',e=>errors.push(String(e)));
  const words=[translated[0].repeat(10),...translated.slice(1)];
  await page.route('**/*',async route=>{
    const req=route.request();
    if(req.url().startsWith('data:'))return route.continue();
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'content-type,x-goog-api-key',
      'access-control-allow-methods':'POST,OPTIONS','content-type':'application/json'};
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
    requests.push({url:new URL(req.url()),body:req.postData()});
    const json=cloud?{data:{translations:[0,2].map(i=>({translatedText:words.slice(i,i+2).join('\n')}))}}:
      [original.map((t,i)=>[words[i],t])];
    await route.fulfill({body:JSON.stringify(json),headers});
  });
  await page.setContent(s.html);
  await page.evaluate(()=>{
    const apply=markup.applyTranslation;
    markup.applyTranslation=items=>{window.overlay=items;apply(items)};
  });
  let cursor=s.returns.length;
  async function pump(){
    s.title=await page.title();s.tick(400);
    while(cursor<s.returns.length)await page.evaluate(s.returns[cursor++]);
  }
  const tool=id=>page.evaluate(id=>window.tool(id),id);
  if(mode==='region'){
    await page.mouse.move(40,180);await page.mouse.down();await page.mouse.move(340,550);await page.mouse.up();
  }else if(!long)await tool('full');
  const rect=mode==='region'?[120,540,900,1110]:[0,0,1179,long?3334:2556];
  await pump();await tool('translate');await pump();await pump();
  const target=page.locator('#googleTarget');
  assert.equal(await target.isVisible(),ask);
  if(ask){
    assert.equal(s.calls.length+requests.length,0);assert.equal(await target.inputValue(),'ja');
    await page.selectOption('#googleTarget','en');await page.locator('#googleApply').tap();await pump();
  }
  if(deep){
    assert.equal(requests.length,0);
    assert.equal(s.calls.length,1);
    const call=s.calls[0];
    assert.equal(call.request.body.target_lang,ask?'EN-US':'JA');
    assert.deepEqual(call.request.body.text,original);
    assert.equal(call.request.body.context,'あの夜は光が届く。\n\nSame Same');
    if(!ask){
      assert(await page.locator('#googleClose').isVisible());
      call.finish(['incomplete']);await pump();await pump();
      assert(await page.locator('#googleStatus.error').isVisible());
      assert(await target.isHidden());assert(await page.locator('#ink').isHidden());
      await page.locator('#googleApply').tap();await pump();
    }
    s.calls.at(-1).finish(words);await pump();
  }else{
    assert.equal(requests.length,1);
    const {url,body}=requests[0];
    if(cloud)assert.deepEqual(JSON.parse(body),{target:'ja',format:'text',q:['あの夜は\n光が届く。','Same\nSame']});
    else {
      assert.equal(url.searchParams.get('tl'),'ja');
      assert.equal(new URLSearchParams(body).get('q'),original.join('\n'));
    }
  }
  assert.match(await page.title(),/:google:\d+:close$/,await page.locator('#googleStatus').textContent());
  await pump();await pump();
  assert(await page.locator('#googlePanel').isHidden());
  // Check every pixel with alpha against its original image-space box, not
  // just the preview dimensions. A long first line must not extend sideways.
  const painted=await page.evaluate(([left,top])=>{
    const c=document.querySelector('#ink'),ctx=c.getContext('2d');
    const pixels=ctx.getImageData(0,0,c.width,c.height).data;
    let count=0,inside=0;
    for(let i=3;i<pixels.length;i+=4)if(pixels[i])count++;
    for(const o of window.overlay){
      for(let y=o.y-top;y<o.y+o.h-top;y++)for(let x=o.x-left;x<o.x+o.w-left;x++)
        if(pixels[4*(y*c.width+x)+3]===255)inside++;
    }
    return {count,inside,size:[c.width,c.height],items:window.overlay.map(o=>
      [o.value,o.x-left,o.y-top,o.w,o.h])};
  },rect);
  assert.deepEqual(painted.size,rect.slice(2));
  let area=0;
  [3,0,1,2].forEach((id,i)=>{
    const [x,y,w,h]=boxes[id],[,,W,H]=rect,pad=Math.max(1,Math.round(h*H*.075));
    const left=Math.floor(x*W)-pad,top=Math.floor((1-y-h)*H)-pad;
    const width=Math.ceil((x+w)*W)+pad-left,height=Math.ceil((1-y)*H)+pad-top;
    assert.deepEqual(painted.items[i],[words[i],left,top,width,height]);
    area+=width*height;
  });
  assert.equal(painted.count,area);assert.equal(painted.inside,area);
  if(deep){
    await tool('translate');await pump();await pump();
    assert.equal(await target.isVisible(),ask);
    assert.equal(s.calls.length,ask?1:3);
    await page.locator('#googleClose').tap();await pump();
    if(!ask)assert(s.calls.at(-1).task.cancelled);
    assert.equal(await page.evaluate(()=>markup.hasTranslation()),true);
    assert.equal(requests.length,0);
    const neighbors=await page.evaluate(()=>translationBoxes([
      {box:[0,.5,.5,.5]},{box:[.5,.5,.5,.5]},{box:[0,0,.5,.5]}
    ],[91,63,300,300]));
    assert.equal(neighbors[0].x+neighbors[0].w,neighbors[1].x);
    assert.equal(neighbors[0].y+neighbors[0].h,neighbors[2].y);
    const calls=await page.evaluate(()=>{
      const ctx=document.createElement('canvas').getContext('2d');
      const draws=[];ctx.fillText=(...args)=>draws.push(args);
      paintTranslation(ctx,{x:5,y:5,w:36,h:22,background:[15,20,35],value:'開放入場'});
      return draws;
    });
    assert.equal(calls.length,1);assert(calls[0][3]<=36);
  }
  privateOnly(s);assert.deepEqual(errors,[]);await page.close();
  console.log('PASS',engine,mode,ask?'ask every time':'use default', 'and exact overlay bounds');
}
(async()=>{
  const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
  try{
    await checkEditor(browser,'region','DeepL',true);
    await checkEditor(browser,'full','DeepL',false);
    await checkEditor(browser,'long','DeepL',false);
    for(const engine of ['Google Translate','Google Cloud'])await checkEditor(browser,'region',engine,false);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
