const fs = require('node:fs');
const path = require('node:path');
const { Script } = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8').replace(/\r\n/g, '\n');
// jinsb only lets a script stay in SpringBoard up to 192 KiB of UTF-8. A larger
// one runs in the app instead: without native toolbar, drawing or callbacks.
const residentLimit = 0x30000, margin = 8*1024;
// The sources keep their comments and indentation. No multi-line strings exist.
const slim = text => text.replace(/^[ \t]*\/\/.*\n/gm,'').replace(/^[ \t]+/gm,'').replace(/\n{2,}/g,'\n');
const targets = {
  '繁體中文':'zh-TW', '简体中文':'zh-CN', English:'en', '日本語':'ja', '한국어':'ko',
  'Français':'fr', Deutsch:'de', 'Español':'es', Italiano:'it', 'Português':'pt', 'Русский':'ru',
  'ไทย':'th', 'Tiếng Việt':'vi', 'Bahasa Indonesia':'id', 'Bahasa Melayu':'ms', 'العربية':'ar'
};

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
function wordTable() {
  const en=JSON.parse(read('en.json')), hans=JSON.parse(read('zh-Hans.json'));
  if (Object.keys(en).join('\n')!==Object.keys(hans).join('\n')) throw Error('Translations differ');
  return Object.keys(en).map(key=>[key,en[key],hans[key]]);
}
function compile() {
  const pkg = JSON.parse(read('package.json'));
  const target=pkg.prefs.find(p=>p.key==='translateTarget');
  if (target.options.slice(1).join()!==Object.keys(targets).join() || target.default!==target.options[0]) throw Error('Translation languages differ');
  const html = slim(editorHTML());
  new Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
  const scroll=slim(scrollHTML());
  new Script(scroll.match(/<script>([\s\S]*?)<\/script>/)[1]);
  const body = read('tweak.js').replace('__VERSION__', pkg.version)
    .replace('__DISPLAY__', () => read('display.js').trim().replace(/^/gm,'  '))
    .replace('__WORD_TABLE__', () => JSON.stringify(wordTable()))
    .replace('__PREVIEW__', () => read('preview.js').trim().replace(/^/gm,'  '))
    .replace('__NATIVE_EDIT__', () => read('native-edit.js').trim().replace(/^/gm,'  '))
    .replace('__SCROLL_APP__', () => read('scroll-app.js').trim().replace(/^/gm,'  '))
    .replace('__OVERLAYS__', () => read('overlays.js').trim().replace(/^/gm,'  '))
    .replace('__SCROLL__', () => read('scroll.js').trim().replace(/^/gm,'  '))
    .replace('__TOOLBAR__', () => read('toolbar.js').trim().replace(/^/gm,'  '))
    .replace('__PHOTOS__', () => read('photos.js').trim().replace(/^/gm,'  '))
    .replace('__INK__', () => read('ink.js').trim().replace(/^/gm,'  '))
    .replace('__TEXT_INPUT__', () => read('text-input.js').trim().replace(/^/gm,'  '))
    .replace('__TRANSLATION__', () => ['translation-plan.js','deepl.js','apple.js','translation.js']
      .map(file=>read(file).trim().replace(/^/gm,'  ')).join('\n'))
    .replace('__TARGETS__', () => JSON.stringify(targets))
    ;
  pkg.script = slim(body).replace('__SCROLL_HTML__', () => JSON.stringify(scroll))
    .replace('__EDITOR__', () => JSON.stringify(html));
  const size = Buffer.byteLength(pkg.script);
  if (size > residentLimit-margin) throw Error('Script of '+size+' bytes is too large to stay in SpringBoard');
  return pkg;
}
if (require.main === module) require('../source.cjs')(compile());
module.exports = compile;
module.exports.editorHTML = editorHTML;
module.exports.scrollHTML = scrollHTML;
