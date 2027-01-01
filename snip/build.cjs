const fs = require('node:fs');
const path = require('node:path');
const { Script } = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8').replace(/\r\n/g, '\n');

function compile() {
  const pkg = JSON.parse(read('package.json'));
  const html = read('editor.html');
  new Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
  pkg.script = read('tweak.js').replace('__VERSION__', pkg.version)
    .replace('__TOOLBAR__', () => read('toolbar.js').trim().replace(/^/gm,'  '))
    .replace('__PHOTOS__', () => read('photos.js').trim().replace(/^/gm,'  '))
    .replace('__EDITOR__', () => JSON.stringify(html));
  return pkg;
}
if (require.main === module) require('../source.cjs')(compile());
module.exports = compile;
