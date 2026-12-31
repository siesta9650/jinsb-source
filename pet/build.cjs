const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const dir = __dirname;
const read = f => fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n');
function compile() {
  const pkg = JSON.parse(read('package.json'));
  const html = read('view.html'), libs = JSON.parse(read('libraries.json'));
  pkg.script = read('tweak.js').replace('__VERSION__', () => JSON.stringify(pkg.version))
    .replace('__PAGE__', () => JSON.stringify(html))
    .replace('__LIBS__', () => JSON.stringify(libs));
  new vm.Script(pkg.script);
  return pkg;
}
if (require.main === module) {
  const pkg = compile(), source = JSON.parse(read('../source.json'));
  const n = source.packages.findIndex(p => p.id === pkg.id);
  if (n === -1) source.packages.push(pkg);
  else source.packages[n] = pkg;
  const note = '、Live2D 透明桌寵';
  if (!source.description.includes(note)) source.description += note;
  fs.writeFileSync(path.join(dir, '../source.json'), JSON.stringify(source, null, 2) + '\n');
  console.log(source.packages.map(p => p.id + ' ' + p.version));
}
module.exports = compile;
