const fs = require('node:fs');
const path = require('node:path');
const { Script } = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8').replace(/\r\n/g, '\n');
const targets = {
  '繁體中文':'zh-TW', '简体中文':'zh-CN', English:'en', '日本語':'ja', '한국어':'ko',
  'Français':'fr', Deutsch:'de', 'Español':'es', Italiano:'it', 'Português':'pt', 'Русский':'ru',
  'ไทย':'th', 'Tiếng Việt':'vi', 'Bahasa Indonesia':'id', 'Bahasa Melayu':'ms', 'العربية':'ar'
};

// jinsb 2.6.0 falls back to the app above 192 KiB. Strip indentation and
// comment-only lines from the shipped scripts. Preserve statement boundaries.
const compact=text=>text.split('\n').map(line=>line.trimStart())
  .filter(line=>line && !line.startsWith('//')).join('\n');
function editorHTML() {
  return read('editor.html')
    .replace('/*__FRAME_CSS__*/', () => read('frame.css'))
    .replace('/*__TEXT_UI__*/', () => read('text-ui.js'))
    .replace('/*__GOOGLE_UI__*/', () => read('google-ui.js'))
    .replace('/*__MARKUP__*/', () => read('markup.js'));
}
function scrollHTML() {
  return read('scroll.html').replace('/*__MATCH__*/', () => read('scroll-match.js'));
}
// Store static markup and translations with short back-references to stay
// within the resident script budget. Leave executable JS as plain source.
function unpack(data) {
  let out='',pos=0;
  for(let i=data.indexOf('~');i>=0;i=data.indexOf('~',pos)){
    out+=data.slice(pos,i);
    const start=out.length-((data.charCodeAt(i+1)-35)*90+data.charCodeAt(i+2)-35);
    out+=out.slice(start,start+data.charCodeAt(i+3)-35);
    pos=i+4;
  }
  return out+data.slice(pos);
}
function packed(text){
  if(text.includes('~'))throw Error('Unexpected compression marker');
  const index=new Map();
  let out='';
  for(let i=0;i<text.length;){
    const prev=index.get(text.slice(i,i+4)),d=i-prev;
    let n=0;
    if(d<8100)while(n<89 && n<d && i+n<text.length && text[prev+n]===text[i+n])n++;
    const span=n>=5?n:1;
    if(span>1)out+='~'+String.fromCharCode(35+Math.floor(d/90),35+d%90,35+n);
    else out+=text[i];
    for(let j=i;j<i+span;j++)index.set(text.slice(j,j+4),j);
    i+=span;
  }
  if(unpack(out)!==text)throw Error('Failed static data round-trip');
  return JSON.stringify(out);
}
function markup(html){
  const start=html.indexOf('<script>');
  return 'unpack('+packed(html.slice(0,start))+')+'+JSON.stringify(html.slice(start));
}
function languages(){
  const keys=Object.keys(JSON.parse(read('en.json')));
  const table={keys};
  for(const lang of ['en','zh-Hans','ja','ko','es']){
    const d=JSON.parse(read(lang+'.json'));
    if(Object.keys(d).length!==keys.length || keys.some(k=>typeof d[k]!=='string'||!d[k]))
      throw Error('Incomplete translation data for '+lang);
    table[lang]=keys.map(k=>d[k]);
  }
  return packed(JSON.stringify(table));
}
function compile() {
  const pkg = JSON.parse(read('package.json'));
  const target=pkg.prefs.find(p=>p.key==='translateTarget');
  if (target.options.join()!==Object.keys(targets).join() || !targets[target.default]) throw Error('Translation languages differ');
  const html = compact(editorHTML());
  new Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
  const scroll=compact(scrollHTML());
  new Script(scroll.match(/<script>([\s\S]*?)<\/script>/)[1]);
  pkg.script = read('tweak.js').replace('__VERSION__', pkg.version)
    .replace('__UNPACK__', () => unpack.toString())
    .replace('__LANGUAGES__', languages)
    .replace('__PINS__', () => read('pins.js').trim().replace(/^/gm,'  '))
    .replace('__PREVIEW__', () => read('preview.js').trim().replace(/^/gm,'  '))
    .replace('__NATIVE_EDIT__', () => read('native-edit.js').trim().replace(/^/gm,'  '))
    .replace('__SCROLL_APP__', () => read('scroll-app.js').trim().replace(/^/gm,'  '))
    .replace('__OVERLAYS__', () => read('overlays.js').trim().replace(/^/gm,'  '))
    .replace('__CAMERA_CONTROL__', () => read('camera-control.js').trim().replace(/^/gm,'  '))
    .replace('__SCROLL__', () => read('scroll.js').trim().replace(/^/gm,'  '))
    .replace('__SCROLL_HTML__', () => markup(scroll))
    .replace('__TOOLBAR__', () => read('toolbar.js').trim().replace(/^/gm,'  '))
    .replace('__PHOTOS__', () => read('photos.js').trim().replace(/^/gm,'  '))
    .replace('__INK__', () => read('ink.js').trim().replace(/^/gm,'  '))
    .replace('__TEXT_INPUT__', () => read('text-input.js').trim().replace(/^/gm,'  '))
    .replace('__TRANSLATION__', () => ['translation-plan.js','providers.js','deepl.js','translation.js']
      .map(file=>read(file).trim().replace(/^/gm,'  ')).join('\n'))
    .replace('__TARGETS__', () => JSON.stringify(targets))
    .replace('__EDITOR__', () => markup(html));
  pkg.script=compact(pkg.script);
  new Script(pkg.script);
  const bytes=Buffer.byteLength(pkg.script,'utf8');
  if (bytes>192*1024) throw Error('Screen Snip exceeds the jinsb 2.6.0 resident script limit ('+bytes+' bytes)');
  return pkg;
}
if (require.main === module) require('../source.cjs')(compile());
module.exports = compile;
module.exports.editorHTML = editorHTML;
module.exports.scrollHTML = scrollHTML;
