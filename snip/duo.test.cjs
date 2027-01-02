// iPhone Duo: an outer and an inner display, folding, turning, and the lock
// state after a respring. The device itself still has to confirm all of it.
const assert=require('node:assert/strict');
const simulate=require('./test.cjs');
const pkg=require('./build.cjs')();
class Pointer{constructor(p){this.p=p}}
function phone(options={}){
  const d={outer:true,inner:true,lock:0,turn:1,stages:[],made:[],calls:[],engine:true,...options};
  const names=[];let value=0,bytes=[0,0,0];
  const tools={mem:n=>n,CLASS:n=>n,nativeAt:p=>p,wrap:()=>({base64EncodedStringWithOptions_:()=>Buffer.from(bytes).toString('base64')}),
    mo:()=>({p:1n}),C:(name,...args)=>{
      d.calls.push(name);
      if(name==='calloc')return 16n;
      if(name==='notify_register_check'){names.push(args[0]);bytes=[names.length-1,0,0];return 0n}
      if(name==='notify_get_state'){assert.equal(names[Number(args[0])],'com.apple.springboard.lockstate');value=d.lock;return d.lock===null?1n:0n}
      if(name==='memcmp')return BigInt(value);
      if(name==='UICreateCGImageFromIOSurface')return args[0]+100n;
      const side=d.s.inner?[2007,2853]:[1398,2034];
      return name==='CGImageGetWidth'?BigInt(side[0]):name==='CGImageGetHeight'?BigInt(side[1]):0n;
    }};
  const s=d.s=simulate({model:'iPhone19,4',locale:'zh-Hans-CN',renderer:'absent',...d.simulate,
    engine:{device:{model:'iPhone19,4',duo:true},
      callback:d.engine?fn=>Object.assign(new Pointer(1n),{fn}):undefined,...(d.engine?{__jinsb:{tools}}:{})},
    setup(s,classes,objc){
      const main=classes.UIScreen.mainScreen();s.screen=[0,0,466,678];s.inner=d.inner;
      const inside=objc({bounds:()=>d.turn>2?[0,0,951,669]:[0,0,669,951],scale:()=>3,isEqual_:v=>v===inside});
      const shown=()=>s.inner?inside:main;
      const scene=objc({screen:shown,activationState:()=>0,keyWindow:()=>null,windows:()=>[]});
      const spring=classes.UIApplication.sharedApplication();
      spring.windowSceneManager=()=>objc({activeDisplayWindowScene:()=>scene});
      spring.activeInterfaceOrientation=()=>d.turn;
      classes.UIApplication.sharedApplication=()=>spring;
      classes.UIWindow.createIOSurfaceFromScreen_=screen=>{assert.equal(screen,shown());d.made.push(screen===inside?'inner':'outer');return new Pointer(7n)};
      const made=classes.UIWindow.alloc();
      classes.UIWindow.alloc=()=>({initWithWindowScene_:own=>{assert.equal(own,scene);return made.initWithWindowScene_(own)}});
      classes.UIView={alloc:()=>({initWithFrame_:()=>{const v={addSubview_(){},setTransform_:t=>v.transform=Array.from(t,n=>n||0),setBounds_:b=>v.bounds=[...b],setCenter_:c=>v.center=[...c]};objc(v);d.stages.push(v);return v}})};
      const image=classes.UIImage.imageWithData_scale_;
      classes.UIImage.alloc=()=>({initWithCGImage_scale_orientation_:(p,scale,turn)=>{d.turned=turn;assert(p instanceof Pointer);assert.equal(p.p,107n);assert.equal(scale,3);return s.input}});
    }});
  s.locked=d.outer;
  return d;
}
const plain=a=>Array.from(a);
{ // Used open after a respring: the outer display is still locked.
  const d=phone(),s=d.s;s.begin();
  assert.deepEqual(d.made,['inner']);assert.equal(s.stock,0);assert(s.visible);
  assert.deepEqual(plain(s.windowFrame),[0,0,669,951]);assert.equal(d.turned,0);
  assert.equal(s.captures,0,'the screenshot service is not asked for the outer display');
  for(const name of ['CGImageRelease','CFRelease','free'])assert(d.calls.includes(name),name);
  assert(s.html.includes('lang="zh-Hans"'));assert(s.html.includes('拷贝'));
  // Folded: what was taken on the inner display goes away.
  s.inner=false;s.tick(200);assert(!s.visible);
  s.locked=false;s.begin();assert.deepEqual(d.made,['inner','outer']);assert.deepEqual(plain(s.windowFrame),[0,0,466,678]);
}
for(const options of [{lock:1},{lock:null},{engine:false}]){ // Really locked, or not known.
  const d=phone(options);d.s.begin();assert.equal(d.s.stock,1);assert.equal(d.made.length,0);assert(!d.s.visible);
}
for(const [turn,transform,image] of [[2,[-1,0,0,-1,0,0],1],[3,[0,1,-1,0,0,0],2],[4,[0,-1,1,0,0,0],3]]){
  const d=phone({turn}),s=d.s;s.begin();const stage=d.stages.at(-1);
  assert(s.visible);assert.deepEqual(plain(s.windowFrame),[0,0,669,951]);
  assert.deepEqual(stage.bounds,turn>2?[0,0,951,669]:[0,0,669,951]);assert.deepEqual(stage.center,[334.5,475.5]);
  assert.deepEqual(stage.transform,transform);assert.equal(d.turned,image);
  if(turn===2){d.turn=1;s.tick(200);assert.deepEqual(stage.transform,[1,0,0,1,0,0]);assert(s.visible)}
}
{ // The scrolling controls sit at the lower edge of the turned interface.
  const d=phone({turn:4,simulate:{captureMode:'Scroll'}}),s=d.s;s.begin();
  const [x,y,w,h]=plain(s.windowFrame);assert.deepEqual([w,h],[96,356]);assert(x>=669-96-60&&x+w<=669&&y>0&&y+h<951,String([x,y,w,h]));
  assert(s.html.includes('lang="zh-Hans"'));
}
{ // Other phones keep the original path, and the lock screen its meaning.
  const s=simulate({});s.begin();assert.equal(s.captures,1);assert(s.visible);
  s.action('cancel');s.locked=true;s.press();assert.equal(s.stock,1);
}
// Without the resident engine: the screenshot service, whose pixels do not turn.
for(const [turn,exif] of [[1,0],[2,3],[3,8],[4,6]]){
  const d=phone({engine:false,outer:false,inner:false,turn}),s=d.s;s.screen=turn>2?[0,0,678,466]:[0,0,466,678];
  s.begin();assert.equal(d.made.length,0);assert.equal(s.captures,1);assert.equal(s.orientation,exif,'turn '+turn);
}
// jinsb refuses to keep a script beyond 192 KiB in SpringBoard.
assert(Buffer.byteLength(pkg.script)<0x30000-8*1024);
// Every text has a translation, and nothing Traditional is left in the Simplified ones.
const en=require('./en.json'),hans=require('./zh-Hans.json');
assert.deepEqual(Object.keys(hans),Object.keys(en));
const trad=/[這個們來時對開關無與為發現實應會讓從說請選區圖標設儲複製擷螢視動畫]/;
for(const t of Object.values(hans))assert(!trad.test(t),t);
const texts=[pkg.description,...pkg.prefs.flatMap(p=>[p.title,...(p.key==='translateTarget'||p.key==='translateEngine'?[]:p.options||[])])];
assert.deepEqual(pkg.languages.map(l=>[l.name,l.code]),[['简体中文','zh-Hans'],['繁體中文','zh-Hant']]);
for(const l of pkg.languages)for(const t of texts)assert(l.strings[t],l.name+': '+t);
for(const t of texts)assert(!/\p{Script=Han}/u.test(t),t);
for(const t of Object.values(pkg.languages[0].strings))assert(!trad.test(t),t);
for(const [language,lang] of [['简体中文','zh-Hans'],['繁體中文','zh-Hant'],['English','en']]){
  const s=simulate({language,material:'glass'});s.begin();assert(s.html.includes('lang="'+lang+'"'));
  assert.equal(s.buttons[9].label,{'zh-Hans':'存储','zh-Hant':'儲存',en:'Save'}[lang]);
}
console.log('PASS iPhone Duo displays, lock state, folding, turning, and three languages');
