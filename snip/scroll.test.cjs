// Run the shipped scroll UI and matcher on real decoded PNG probes.
const {chromium,webkit}=require('playwright');
const assert=require('node:assert/strict');
const build=require('./build.cjs');
const useWebKit=process.argv.includes('--webkit');

function samplePages(){
  const sheet=document.createElement('canvas');
  const H=2556,W=1179;
  sheet.width=W;sheet.height=H*3;
  const c=sheet.getContext('2d');
  c.fillStyle='#fff';c.fillRect(0,0,W,sheet.height);
  for(let n=0,y=0;y<sheet.height-20;n++){
    c.fillStyle=['#353f6d','#2aabb3','#af3879','#496a53'][n%4];
    c.fillRect(42,y+34,139,125);
    c.fillStyle='#212940';c.font='bold 58px sans-serif';
    c.fillText('Page '+(n+1)+' · '+['Heading','Example','Details','Another topic','Notes'][n%5],219,y+85);
    c.font='41px sans-serif';c.fillStyle='#434b5d';
    c.fillText('A sentence with '+(n*53)+' words. '+('Example '.repeat(n%4)),220,y+151);
    if(n%5===2){
      const g=c.createLinearGradient(64,y+160,W-64,y+509);
      g.addColorStop(0,'#5a62ff');g.addColorStop(1,'#9bfffe');
      c.fillStyle=g;c.fillRect(75,y+209,W-148,286);y+=340;
    }
    y+=212+(n*73%79);
  }
  function frame(offset,style='normal'){
    const src=document.createElement('canvas');
    src.width=W;src.height=H;
    const ctx=src.getContext('2d');
    ctx.drawImage(sheet,0,-offset);
    if(style==='repeat'){
      ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);
      ctx.fillStyle='#212529';
      for(let i=-offset%300;i<H;i+=300)ctx.fillRect(130,i,900,119);
    }
    if(style==='blank'){ctx.fillStyle='#eee';ctx.fillRect(0,0,W,H)}
    ctx.fillStyle='#11223b';ctx.fillRect(0,0,W,style==='bar'?120:274);
    ctx.fillStyle='#d2d4d9';ctx.fillRect(0,H-207,W,207);
    ctx.font='47px system-ui';ctx.fillText('9:4'+(offset?2:1),54,87);
    if(offset){ctx.fillStyle='#999';ctx.fillRect(W-11,600+offset/2,8,210)}
    const probe=document.createElement('canvas');
    probe.width=64;probe.height=H;
    const out=probe.getContext('2d');
    out.drawImage(src,0,0,64,H);
    return probe.toDataURL('image/png').split(',')[1];
  }
  window.framePNG=frame;
}

(async()=>{
  const browser=useWebKit?await webkit.launch():await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
  try{
    for(const [width,lang] of [[296,'en'],[356,'zh-Hant']]){
      const page=await browser.newPage({viewport:{width,height:96},hasTouch:true,isMobile:true});
      page.setDefaultTimeout(4500);
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.setContent(build.scrollHTML().replace('lang="zh-Hant"','lang="'+lang+'"'));
      assert.match(await page.title(),/Scroll:1:ready/);
      for(const key of ['busy','ready','same','overlap','ambiguous','denied','limit','undo','retry','finish']){
        const fits=await page.evaluate(key=>{
          scrollState(10,14526,key,key==='limit');
          const header=document.querySelector('header');
          return header.scrollWidth<=header.clientWidth+1&&document.body.scrollWidth<=innerWidth&&
            [...document.querySelectorAll('button')].every(b=>b.clientWidth>=44&&b.clientHeight>=44);
        },key);
        assert(fits,lang+' layout '+key);
      }
      await page.evaluate(()=>window.scrollState(1,2556,'ready'));
      assert(await page.locator('#undo').isDisabled());
      await page.locator('#add').tap();
      assert.match(await page.title(),/:add$/);assert(await page.locator('#add').isDisabled());
      await page.evaluate(samplePages);
      const trials=[[1331,'normal'],[100,'normal'],[774,'normal'],[1264,'bar'],[0,'normal'],[2512,'normal'],[749,'repeat'],[940,'blank']];
      for(const [d,style] of trials){
        const match=await page.evaluate(async([d,style])=>{
          const a=framePNG(0,style==='bar'?'normal':style),b=framePNG(d,style);
          await comparePages(8,2556,a,b);
          return document.title.split(':').pop();
        },[d,style]);
        if(!d||d>2400||['repeat','blank'].includes(style)){
          assert.match(match,/^(same|overlap|ambiguous)$/,lang+' '+style+' '+d+': '+match);
        }else{
          const [shift,cut]=match.split(',').map(Number);
          assert.equal(shift,d,lang+' '+style+' '+match);
          assert(cut>=120&&cut+d<2556-207,'cut touches a fixed bar');
        }
      }
      await page.evaluate(()=>window.scrollState(2,3887,'ready'));
      await page.locator('#undo').tap();assert.match(await page.title(),/:undo$/);
      await page.evaluate(()=>window.scrollState(2,3887,'ready'));
      await page.locator('#done').tap();assert.match(await page.title(),/:done$/);
      await page.locator('#cancel').tap();assert.match(await page.title(),/:cancel$/);
      assert.deepEqual(errors,[]);
      await page.close();
      console.log('PASS real PNG matching, stationary bars, short moves, repeated rows, blank and overscroll',lang,width);
    }
    const page=await browser.newPage({viewport:{width:393,height:852}});
    const html=build.editorHTML().replace('__TOOLS__','web');
    await page.setContent(html.replace('__SIZE__','[1179,2556]'));
    await page.locator('#long').click();
    assert.match(await page.title(),/:long$/);
    await page.goto('about:blank');
    await page.setContent(html.replace('__LONG__','yes').replace('__SIZE__','[1179,6162]'));
    assert(await page.locator('#long').isHidden());
    assert.equal(await page.locator('#full').getAttribute('aria-pressed'),'true');
    await page.locator('#save').click();
    assert.match(await page.title(),/save:0,0,1179,6162$/);
    console.log('PASS long-image review defaults to the entire stitched output');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
