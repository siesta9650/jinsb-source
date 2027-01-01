// Run with Playwright and CHROME_PATH. Network requests are intercepted.
const {chromium}=require('playwright'), assert=require('node:assert/strict');
const path=require('node:path'), fs=require('node:fs');
const sim=require('./test.cjs');
const root=path.resolve(__dirname,'..');
const origin='https://ting-live2d.invalid/';
const models=[];
const stub=sim();
const errors=[];
async function check(){
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:['--mute-audio']});
 try{
  const ctx=await browser.newContext();
  await ctx.route('**/*',async r=>{
    const u=new URL(r.request().url());
    if(u.href===origin)return r.fulfill({contentType:'text/html',body:stub.loads.at(-1).replace('\ninit();','\nmark("guide");')});
    if(u.origin==='https://raw.githubusercontent.com'&&/^\/siesta9650\/jinsb-source\/main\/live2d\/(anon|soyo)\.zip$/.test(u.pathname)){
      const file=u.pathname.split('/').pop();models.push(file);
      const bytes=fs.readFileSync(path.join(root,'live2d',file));
      const digest=require('node:crypto').createHash('sha256').update(bytes).digest('hex');
      assert.equal(u.searchParams.get('v'),digest);
      return r.fulfill({headers:{'access-control-allow-origin':'*'},body:bytes});
    }
    return r.abort();
  });
  const open=async()=>{
    const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));
    await p.goto(origin);
    return p;
  };
  async function load(p){
    return p.evaluate(async()=>{
      const lengths=[];
      for(const file of [options.file,options.guest.file]) lengths.push((await modelBytes(file,()=>{})).length);
      return lengths;
    });
  }
  let page=await open();
  const first=await load(page);
  assert.deepEqual(models,['anon.zip','soyo.zip']);
  stub.prefs.slot='造型 / Outfit 3';stub.apply();
  await page.reload();
  assert.equal(await page.evaluate(()=>options.slot),3);
  assert.deepEqual(await load(page),first);
  await page.close();
  stub.prefs.sourceMode='長崎爽世 / 長崎そよ / Soyo';stub.apply();
  page=await open();
  assert.deepEqual(await load(page),first.slice().reverse());
  assert.equal(models.length,2);
  await page.evaluate(async()=>{
    const record=await cacheRequest('anon.zip');
    record.bytes[30]^=1;
    await cacheRequest('anon.zip',record);
  });
  await load(page);
  assert.deepEqual(models,['anon.zip','soyo.zip','anon.zip']);
  await page.evaluate(async()=>{
    const record=await cacheRequest('soyo.zip');
    record.sha='old';await cacheRequest('soyo.zip',record);
  });
  await load(page);
  assert.equal(models.at(-1),'soyo.zip');assert.equal(models.length,4);
  await page.evaluate(()=>Object.defineProperty(window,'indexedDB',{get(){throw Error('unavailable')}}));
  assert.deepEqual(await load(page),first.slice().reverse());
  assert.equal(models.length,6);
  assert.deepEqual(errors,[]);
  console.log('PASS: cold start, reload, outfit, new page, role swap, corrupt and stale entries, unavailable storage');
 }finally{await browser.close()}
}
check().catch(e=>{console.error(e);process.exitCode=1});
