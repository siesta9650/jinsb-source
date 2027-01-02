const fs = require('node:fs');
const path = require('node:path');
const { Script } = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8').replace(/\r\n/g, '\n');

function editorHTML() {
  return read('editor.html')
    .replace('/*__TEXT_UI__*/', () => read('text-ui.js'))
    .replace('/*__MARKUP__*/', () => read('markup.js'));
}
function scrollHTML() {
  return read('scroll.html').replace('/*__MATCH__*/', () => read('scroll-match.js'));
}
function compile() {
  const pkg = JSON.parse(read('package.json'));
  const html = editorHTML();
  new Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
  const scroll=scrollHTML();
  new Script(scroll.match(/<script>([\s\S]*?)<\/script>/)[1]);
  pkg.script = read('tweak.js').replace('__VERSION__', pkg.version)
    .replace('__ENGLISH__', () => JSON.stringify(JSON.parse(read('en.json'))))
    .replace('__PREVIEW__', () => read('preview.js').trim().replace(/^/gm,'  '))
    .replace('__NATIVE_EDIT__', () => read('native-edit.js').trim().replace(/^/gm,'  '))
    .replace('__SCROLL_APP__', () => read('scroll-app.js').trim().replace(/^/gm,'  '))
    .replace('__SCROLL__', () => read('scroll.js').trim().replace(/^/gm,'  '))
    .replace('__SCROLL_HTML__', () => JSON.stringify(scroll))
    .replace('__TOOLBAR__', () => read('toolbar.js').trim().replace(/^/gm,'  '))
    .replace('__PHOTOS__', () => read('photos.js').trim().replace(/^/gm,'  '))
    .replace('__INK__', () => read('ink.js').trim().replace(/^/gm,'  '))
    .replace('__TEXT_INPUT__', () => read('text-input.js').trim().replace(/^/gm,'  '))
    .replace('__TRANSLATION__', () => read('translation.js').trim().replace(/^/gm,'  '))
    .replace('__EDITOR__', () => JSON.stringify(html));
  return pkg;
}
if (require.main === module) require('../source.cjs')(compile());
module.exports = compile;
module.exports.editorHTML = editorHTML;
module.exports.scrollHTML = scrollHTML;
