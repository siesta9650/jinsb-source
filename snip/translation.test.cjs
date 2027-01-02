// Run the published package through the same frozen-image host as the OCR tests.
const assert=require('node:assert/strict');
const simulate=require('./test.cjs');
const lines=['  日本語  ', ' ', 'private "text" <&> 😀'];
const text='日本語\nprivate "text" <&> 😀';
const noop=()=>{};
function host(mode='normal',options={}) {
  return simulate({material:'glass',translateEngine:'iOS Translate',translateTarget:'日本語',lines,...options,setup(s,classes,objc){
    const root=classes.UIViewController.alloc().init();
    root.presentViewController_animated_completion_=sheet=>{
      if (mode==='ignored' || (sheet.native && mode==='timeout')) return;
      if (sheet.native && mode==='throws') throw Error();
      s.presented=sheet;
    };
    const make=methods=>({alloc:()=>methods});
    classes.NSAttributedString=make({initWithString_:source=>({source})});
    classes.NSLocale.localeWithLocaleIdentifier_=v=>({language:v});
    const translate=objc({native:true,setText_:v=>s.source=v.source,setIsSourceEditable_:v=>s.editable=v,
      setTargetLocale_:v=>s.locale=v.language,
      setModalPresentationStyle_:v=>s.style=v});
    const type=objc({...make({init:()=>translate}),isAvailable:()=>mode!=='unavailable'});
    if (mode==='load') {
      classes.NSBundle=objc({bundleWithPath_:path=>objc({load(){
        s.path=path;
        classes.LTUITranslationViewController=type;
      }})});
    } else if (mode!=='missing') classes.LTUITranslationViewController=type;
    if (mode==='selector') delete translate.setText_;
    const view=objc({bounds:()=>s.screen,setBackgroundColor_:noop,addSubview_:noop});
    classes.UIViewController=make({init:()=>objc({view:()=>view})});
    classes.UIColor.systemBackgroundColor=()=>1;
    classes.UIFont.systemFontOfSize_=n=>n;
    const label=classes.UILabel.alloc();
    classes.UILabel=make({initWithFrame_:frame=>objc({...label.initWithFrame_(frame),
      setText_:v=>s.hint=v,setAutoresizingMask_:noop})});
    const button=classes.UIButton.buttonWithType_;
    classes.UIButton.buttonWithType_=id=>Object.assign(button(id),{setAutoresizingMask_:noop});
    classes.UITextView=make({initWithFrame_textContainer_:()=>objc({setAutoresizingMask_:noop,
      setEditable_:v=>s.editable=v,setSelectable_:v=>s.selectable=v,setFont_:noop,setText_:v=>s.readonly=v})});
  }});
}
function privateOutput(s) {
  assert.equal(s.photos.length+s.permissions.length+s.shares.length+s.writes.length+
    s.strings.length+s.reads+s.sounds.length+s.edits.length+s.stock,0);
  assert.equal(s.captures,1);
  for (const line of [s.log,s.returns]) assert.doesNotMatch(line.join(''),/private|日本語/);
}
for (const full of [true,false]) {
  const s=host(full?'load':'normal');
  s.begin();
  const image=s.displayed;
  const area=full?'0,0,1179,2556':'10,20,450,220';
  s.action('translate:'+area);
  assert(s.presented?.native);
  assert.equal(s.locale,'ja');assert.match(s.html,/connect-src 'none'/);
  if (full) assert.match(s.path,/TranslationUIServices.framework$/);
  assert.equal(s.source,text);assert.equal(s.editable,false);assert.equal(s.style,1);
  assert.equal(s.windowLevel,0);
  assert.deepEqual(s.ocr[0].first,full?[0,0]:[10,20]);
  assert.deepEqual(s.ocr[0].last,full?[1178,2555]:[459,239]);
  s.tick(3000);assert(s.presented.native);
  s.presented=null;s.tick(160);
  assert.equal(s.returns.at(-1),'window.resumeEditor("")');
  assert.equal(s.windowLevel,2001);assert.equal(s.displayed,image);
  privateOutput(s);
  s.action('ocr:'+area);
  assert.deepEqual(s.strings,[text]);assert.equal(s.captures,1);
}
for (const mode of ['missing','unavailable','selector','throws','timeout']) {
  const s=host(mode,{language:'English'});
  s.begin();s.action('translate:10,20,450,220');s.tick(2400);
  assert(s.presented&&!s.presented.native,mode);
  assert.equal(s.readonly,text);assert.equal(s.editable,false);assert.equal(s.selectable,true);
  assert.match(s.hint,/choose Translate/);
  assert.equal(s.buttons.at(-1).title,'Done');
  s.buttons.at(-1).tap();s.tick(100);
  assert.equal(s.presented,null);assert.equal(s.windowLevel,2001);
  assert.equal(s.returns.at(-1),'window.resumeEditor("")');
  assert.equal(s.ocr.length,1);privateOutput(s);
}
for (const opts of [{lines:[]},{lines:[' ']},{vision:'failed'},{vision:false}]) {
  const s=host('normal',opts);s.begin();s.action('translate:10,20,450,220');
  assert(!s.presented&&s.visible);assert.match(s.returns.at(-1),/找不到文字|辨識失敗/);
  privateOutput(s);
}
for (const op of ['lock','disable','cancel','ignored','other']) {
  const s=host(op);s.begin();
  if (op==='cancel') {
    s.title='Snip:2:translate:10,20,450,220';s.tick(100);
    assert.equal(s.ocr.length,1);
    s.action('cancel');
  } else {
    if (op==='other') s.presented={other:true};
    s.action('translate:10,20,450,220');
    if (op==='disable') s.enable(false);
    if (op==='lock') s.locked=true;
  }
  s.tick(4300);
  privateOutput(s);
  if (op==='ignored'||op==='other') {
    assert(s.visible);assert.match(s.returns.at(-1),/無法開啟翻譯/);
    if (op==='other') assert(s.presented.other);
  } else assert(!s.visible&&!s.presented);
  assert.equal(s.windowLevel,2001);
}
console.log('PASS translation sheet, original crop, return to OCR, selectable fallback, privacy, recovery, lock and cancel');
