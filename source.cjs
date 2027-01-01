// Publish a complete package with: node source.cjs path/to/package.json
// The pet and charge builders call the same publisher directly.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { Script } = require('node:vm');
const indexPath = path.join(__dirname, 'source.json');
const serialize = value => Buffer.from(JSON.stringify(value, null, 1) + '\n');

function publish(...packages) {
  const index = JSON.parse(fs.readFileSync(indexPath));
  const files = new Map();
  for (const pkg of packages) {
    const { script, prefs, ...summary } = pkg;
    const { id, name, version } = summary;
    if (!/^[\w-][\w.-]{0,99}$/.test(id || '') || !/^[\w.+-]+$/.test(version || '') ||
        !name || typeof script !== 'string' || !script.trim()) {
      throw Error('Invalid package: ' + id);
    }
    new Script(script, { filename: id + '.js' });
    const file = 'packages/' + id + '-' + version + '.json';
    const bytes = serialize(pkg);
    if (bytes.length > 2 * 1024 * 1024) throw Error(file + ' exceeds the jinsb 2 MiB limit');
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const entry = { ...summary, file, sha256 };
    // jinsb keeps the index icon when it installs the downloaded package.
    const icon = 'icons/' + id + '.png';
    if (!entry.icon && fs.existsSync(path.join(__dirname, icon))) entry.icon = icon;
    const i = index.packages.findIndex(p => p.id === id);
    if (i < 0) index.packages.push(entry);
    else {
      const oldName = index.packages[i].name;
      if (oldName && oldName !== name && index.description) {
        index.description = index.description.replace(oldName, () => name);
      }
      index.packages[i] = entry;
    }
    files.set(file, bytes);
  }

  // Finish and validate all packages before replacing the public list.
  if (index.packages.some(p => !p.file || !p.sha256 || 'script' in p || 'prefs' in p)) {
    throw Error('Every index entry must point to a separate package');
  }
  const data = serialize(index);
  if (data.length > 8 * 1024 * 1024) throw Error('source.json exceeds the jinsb 8 MiB limit');
  fs.mkdirSync(path.join(__dirname, 'packages'), { recursive: true });
  for (const [file, bytes] of files) fs.writeFileSync(path.join(__dirname, file), bytes);
  fs.writeFileSync(indexPath, data);
  console.log('source.json: %d bytes, %d packages', data.length, index.packages.length);
}

if (require.main === module) {
  const paths = process.argv.slice(2);
  if (!paths.length) throw Error('Usage: node source.cjs <complete-package.json> [...]');
  publish(...paths.map(file => JSON.parse(fs.readFileSync(file))));
}
module.exports = publish;
